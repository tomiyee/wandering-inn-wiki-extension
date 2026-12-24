import data from '@/data/characters.json';
import {
  chapterPosition,
  createMatcher,
  type Character,
} from '@/utils/characters';
import { PreviewCard } from '@/utils/preview-card';
import { enabledSetting } from '@/utils/settings';

const CHAPTER_SELECTOR = '#reader-content';
const NAME_CLASS = 'wandering-inn-wiki-name';
const SKIPPED_ELEMENTS = `.${NAME_CLASS}, a, button, form, script, style, textarea`;
const OPEN_DELAY = 150;
const CLOSE_DELAY = 250;

export default defineContentScript({
  matches: ['*://wanderinginn.com/*', '*://www.wanderinginn.com/*'],
  async main(ctx) {
    const position = chapterPosition(location.pathname, data);
    const chapter = document.querySelector<HTMLElement>(CHAPTER_SELECTOR);
    if (position === undefined || !chapter) return;

    let stop: (() => void) | undefined;
    const update = (enabled: boolean) => {
      stop?.();
      stop = enabled ? start(chapter, position) : undefined;
    };
    const unwatch = enabledSetting.watch(update);
    ctx.onInvalidated(() => {
      unwatch();
      update(false);
    });
    const enabled = await enabledSetting.getValue();
    if (ctx.isValid) update(enabled);
  },
});

/** Marks character names in the chapter. Returns a function that undoes it. */
function start(chapter: HTMLElement, position: number) {
  const controller = new AbortController();
  const { signal } = controller;
  const characters = new WeakMap<Element, Character>();

  const style = document.createElement('style');
  style.textContent = `
    .${NAME_CLASS} {
      cursor: pointer;
      text-decoration: underline dotted;
      text-decoration-color: color-mix(in srgb, currentColor 55%, transparent);
      text-decoration-thickness: 1px;
      text-underline-offset: 0.2em;
      -webkit-tap-highlight-color: transparent;
    }
    .${NAME_CLASS}:hover { text-decoration-style: solid; }
  `;
  document.head.append(style);

  const card = new PreviewCard(data);
  document.body.append(card.host);

  // Protected chapters are filled in after the page loads.
  const observer = new MutationObserver(() => mark());
  const mark = () => {
    observer.disconnect();
    markNames(chapter, position, characters);
    observer.observe(chapter, { childList: true, subtree: true });
  };
  mark();

  const nameAt = (target: EventTarget | null) => {
    const name =
      target instanceof Element
        ? target.closest<HTMLElement>(`.${NAME_CLASS}`)
        : null;
    const character = name && characters.get(name);
    return character ? { name, character } : undefined;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (action: () => void, delay: number) => {
    clearTimeout(timer);
    timer = setTimeout(action, delay);
  };
  const closeSoon = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') schedule(() => card.hide(), CLOSE_DELAY);
  };

  // Touch also fires hover events, which are left to the click handler.
  chapter.addEventListener(
    'pointerover',
    (event) => {
      const hit = nameAt(event.target);
      if (!hit || event.pointerType !== 'mouse') return;
      if (card.isOpenFor(hit.name)) clearTimeout(timer);
      else {
        schedule(() => card.show(hit.name, hit.character, event), OPEN_DELAY);
      }
    },
    { signal },
  );
  chapter.addEventListener(
    'pointerout',
    (event) => {
      if (nameAt(event.target)) closeSoon(event);
    },
    { signal },
  );
  card.host.addEventListener('pointerenter', () => clearTimeout(timer), {
    signal,
  });
  card.host.addEventListener('pointerleave', closeSoon, { signal });

  document.addEventListener(
    'click',
    (event) => {
      if (event.composedPath().includes(card.host)) return;
      clearTimeout(timer);
      const hit = nameAt(event.target);
      if (hit) card.show(hit.name, hit.character, event);
      else card.hide();
    },
    { signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && card.openAnchor) {
        clearTimeout(timer);
        card.openAnchor.focus({ preventScroll: true });
        card.hide();
        return;
      }
      const hit = nameAt(event.target);
      if (hit && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        card.show(hit.name, hit.character);
        card.focus();
      }
    },
    { signal },
  );
  // The card is fixed to the viewport, so it would drift away from the name.
  const hideOnMove = () => {
    clearTimeout(timer);
    card.hide();
  };
  document.addEventListener('scroll', hideOnMove, { signal, passive: true });
  window.addEventListener('resize', hideOnMove, { signal });

  return () => {
    controller.abort();
    clearTimeout(timer);
    observer.disconnect();
    card.host.remove();
    style.remove();
    for (const name of chapter.querySelectorAll(`.${NAME_CLASS}`)) {
      const parent = name.parentNode;
      name.replaceWith(...name.childNodes);
      parent?.normalize();
    }
  };
}

function markNames(
  chapter: HTMLElement,
  position: number,
  characters: WeakMap<Element, Character>,
) {
  const walker = document.createTreeWalker(chapter, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!text.parentElement?.closest(SKIPPED_ELEMENTS)) texts.push(text);
  }

  const findNames = createMatcher(data, position, chapter.textContent ?? '');
  // Every mention opens the card, but only the first is a tab stop, so
  // keyboard users don't have to step through hundreds of them.
  const seen = new Set<string>();
  for (const text of texts) {
    const matches = findNames(text.data);
    if (!matches.length) continue;
    const parts: (string | Node)[] = [];
    let end = 0;
    for (const match of matches) {
      const name = document.createElement('span');
      name.className = NAME_CLASS;
      name.textContent = text.data.slice(match.start, match.end);
      name.tabIndex = seen.has(match.character.page) ? -1 : 0;
      if (name.tabIndex === 0) name.setAttribute('role', 'button');
      seen.add(match.character.page);
      characters.set(name, match.character);
      parts.push(text.data.slice(end, match.start), name);
      end = match.end;
    }
    parts.push(text.data.slice(end));
    text.replaceWith(...parts);
  }
}
