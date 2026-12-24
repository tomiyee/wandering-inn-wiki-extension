import {
  firstSeen,
  portraitUrl,
  wikiUrl,
  type Character,
  type CharacterData,
} from './characters';

const STYLE = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .card {
    --background: #fffdf8;
    --text: #26221c;
    --muted: #6a6257;
    --line: #ddd5c7;
    --accent: #1f4d3a;
    --on-accent: #fff;
    position: fixed;
    z-index: 2147483647;
    display: flex;
    gap: 14px;
    width: 340px;
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    overflow: auto;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--background);
    color: var(--text);
    box-shadow: 0 8px 28px rgb(0 0 0 / 35%);
    font: 15px/1.4 system-ui, sans-serif;
    text-align: left;
  }
  .card[hidden], .backdrop[hidden] { display: none; }
  .portrait {
    flex: none;
    width: 104px;
    height: 132px;
    border-radius: 8px;
    background: var(--line);
    object-fit: cover;
    object-position: top;
  }
  div.portrait {
    display: grid;
    place-items: center;
    padding: 8px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
  .body { flex: 1; min-width: 0; }
  h2 { margin: 0 0 6px; font-size: 19px; line-height: 1.25; overflow-wrap: anywhere; }
  p { margin: 0 0 2px; }
  .credit { color: var(--muted); font-size: 12px; }
  a {
    display: inline-block;
    margin-top: 10px;
    padding: 8px 14px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
    text-decoration: none;
  }
  .warning { margin-top: 4px; color: var(--muted); font-size: 12px; }
  :focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .close {
    display: none;
    flex: none;
    width: 44px;
    height: 44px;
    margin: -8px -8px 0 -14px;
    border: 0;
    background: none;
    color: inherit;
    font: 26px/1 system-ui, sans-serif;
    cursor: pointer;
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483646;
    background: rgb(0 0 0 / 40%);
  }
  .sheet {
    inset: auto 0 0 !important;
    width: 100%;
    max-width: none;
    max-height: 80dvh;
    padding: 18px 18px calc(18px + env(safe-area-inset-bottom));
    border-width: 1px 0 0;
    border-radius: 16px 16px 0 0;
  }
  .sheet .close { display: block; }
  .sheet a { display: block; padding: 12px; text-align: center; }
  @media (prefers-color-scheme: dark) {
    .card {
      --background: #24211d;
      --text: #f1ebe0;
      --muted: #b3a999;
      --line: #474037;
      --accent: #a8d5bf;
      --on-accent: #12291f;
    }
  }
`;

/** Below this width the card is a sheet at the bottom of the screen. */
const SHEET_QUERY = '(max-width: 600px)';
const GAP = 6;
const MARGIN = 8;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** The character preview, isolated from the page's styles in a shadow root. */
export class PreviewCard {
  readonly host = element('div');
  private readonly card = element('section', 'card');
  private readonly backdrop = element('div', 'backdrop');
  private anchor?: HTMLElement;

  constructor(private readonly data: CharacterData) {
    this.card.hidden = true;
    this.card.setAttribute('role', 'dialog');
    this.backdrop.hidden = true;
    this.backdrop.addEventListener('click', () => this.hide());
    this.host
      .attachShadow({ mode: 'open' })
      .append(element('style', '', STYLE), this.backdrop, this.card);
  }

  isOpenFor(anchor: HTMLElement) {
    return this.anchor === anchor;
  }

  /** The link that opened the card, if it is open. */
  get openAnchor() {
    return this.anchor;
  }

  /**
   * @param point Pointer position, to pick the right line of a wrapped name.
   */
  show(anchor: HTMLElement, character: Character, point?: { y: number }) {
    this.anchor = anchor;
    // Only the name as written here. The full name can be a spoiler.
    const name = anchor.textContent ?? '';
    this.card.setAttribute('aria-label', `About ${name}`);
    this.card.replaceChildren(...this.render(name, character));
    this.card.hidden = false;
    this.card.scrollTop = 0;

    const sheet = matchMedia(SHEET_QUERY).matches;
    this.card.classList.toggle('sheet', sheet);
    this.backdrop.hidden = !sheet;
    if (!sheet) this.position(anchor, point);
  }

  hide() {
    this.anchor = undefined;
    this.card.hidden = true;
    this.backdrop.hidden = true;
  }

  focus() {
    this.card.querySelector('a')?.focus();
  }

  private render(name: string, character: Character) {
    const body = element('div', 'body');
    const facts = [character.species, character.gender].filter(Boolean);
    const first = firstSeen(character, this.data);
    body.append(element('h2', '', name));
    if (facts.length) body.append(element('p', '', facts.join(' · ')));
    if (first) body.append(element('p', '', `First appears: ${first}`));
    const credit = element('p', 'credit', `Art by ${character.artist}`);
    if (character.artist) body.append(credit);

    const link = element('a', '', 'Open wiki page');
    link.href = wikiUrl(character);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link, element('p', 'warning', 'The wiki page has spoilers.'));

    const close = element('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => {
      this.anchor?.focus({ preventScroll: true });
      this.hide();
    });

    return [this.renderPortrait(name, character, credit), body, close];
  }

  private renderPortrait(
    name: string,
    character: Character,
    credit: HTMLElement,
  ) {
    const placeholder = element('div', 'portrait', 'No picture');
    if (!character.image) return placeholder;

    const image = element('img', 'portrait');
    image.alt = `Fan art of ${name}`;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => {
      placeholder.textContent = 'Picture unavailable';
      image.replaceWith(placeholder);
      credit.remove();
    });
    image.src = portraitUrl(character.image);
    return image;
  }

  private position(anchor: HTMLElement, point?: { y: number }) {
    const lines = [...anchor.getClientRects()];
    const line =
      lines.find(({ top, bottom }) => point && point.y >= top && point.y <= bottom) ??
      lines[0] ??
      anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = this.card;
    const viewportWidth = document.documentElement.clientWidth;
    const left = Math.min(line.left, viewportWidth - width - MARGIN);
    const below = line.bottom + GAP;
    const fitsBelow = below + height + MARGIN <= innerHeight;
    const top = fitsBelow ? below : line.top - GAP - height;
    this.card.style.left = `${Math.max(MARGIN, left)}px`;
    this.card.style.top = `${Math.max(MARGIN, top)}px`;
  }
}
