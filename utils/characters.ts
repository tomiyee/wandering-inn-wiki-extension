export interface Character {
  /** Wiki page title. Can itself be a spoiler, so don't show it. */
  page: string;
  names: string[];
  /** Index of the first chapter in which the character may be linked. */
  first: number;
  hideFirst?: boolean;
  species?: string;
  gender?: string;
  image?: string;
  artist?: string;
}

/** Contents of data/characters.json. Chapters are [path, name] pairs. */
export interface CharacterData {
  chapters: string[][];
  characters: Character[];
}

export interface NameMatch {
  start: number;
  end: number;
  character: Character;
}

const WIKI = 'https://wiki.wanderinginn.com/';

export const wikiUrl = ({ page }: Character) =>
  WIKI + encodeURIComponent(page.replaceAll(' ', '_'));

export const portraitUrl = (image: string) =>
  `${WIKI}Special:Redirect/file/${encodeURIComponent(image)}?width=480`;

/**
 * Position of a page in reading order, or undefined if it isn't a chapter we
 * can place. Chapters newer than the index count as the latest.
 */
export function chapterPosition(
  pathname: string,
  { chapters }: CharacterData,
): number | undefined {
  const path = pathname.match(/^\/(\d{4}\/\d\d\/\d\d\/[^/]+)/)?.[1];
  if (!path) return undefined;
  const index = chapters.findIndex(([known]) => known === path);
  if (index >= 0) return index;
  const newest = chapters.at(-1)?.[0] ?? '';
  return path.slice(0, 10) > newest.slice(0, 10) ? chapters.length : undefined;
}

export function firstSeen(
  character: Character,
  { chapters }: CharacterData,
): string | undefined {
  const name = chapters[character.first]?.[1];
  if (character.hideFirst || !name) return undefined;
  return /^\d/.test(name) ? `Chapter ${name}` : name;
}

const normalize = (text: string) => text.replaceAll('’', "'");
const LETTER = /[\p{L}\p{N}]/u;
const SENTENCE_START = /(^|[.!?…:;—–"“”‘*(]|\.\.\.)[\s"“”‘*(]*$/u;

/**
 * Creates a function that finds the characters named in a piece of text.
 *
 * @param position Reading position. Characters introduced later are ignored,
 *   so a link never gives away that a word is going to be a name.
 * @param chapterText The whole chapter, used to spot names that are also
 *   ordinary words in it, such as Bird or Rags.
 */
export function createMatcher(
  { characters }: CharacterData,
  position: number,
  chapterText: string,
): (text: string) => NameMatch[] {
  // Names grouped by their leading letters, longest first.
  const byStart = new Map<string, { name: string; character: Character }[]>();
  for (const character of characters) {
    if (character.first > position) continue;
    for (const name of character.names.map(normalize)) {
      const start = name.match(/^\p{L}+/u)?.[0];
      if (!start) continue;
      const group = byStart.get(start) ?? [];
      group.push({ name, character });
      byStart.set(start, group);
    }
  }
  for (const group of byStart.values()) {
    group.sort((a, b) => b.name.length - a.name.length);
  }

  const lowercaseWords = new Set(chapterText.match(/(?<!\p{L})\p{Ll}+/gu));

  return (original) => {
    const text = normalize(original);
    const matches: NameMatch[] = [];
    let end = 0;
    for (const word of text.matchAll(/(?<![\p{L}\p{N}])\p{Lu}\p{L}*/gu)) {
      const start = word.index;
      if (start < end) continue;
      const found = byStart
        .get(word[0])
        ?.find(
          ({ name }) =>
            text.startsWith(name, start) &&
            !LETTER.test(text[start + name.length] ?? ''),
        );
      if (!found) continue;
      const { name, character } = found;
      const before = text.slice(0, start);
      const after = text.slice(start + name.length);

      // [Skills] and [Classes] can contain names or name-like words.
      if (before.lastIndexOf('[') > before.lastIndexOf(']')) continue;
      if (!name.includes(' ')) {
        // Part of someone else's longer name, or a house: "du Marquin".
        if (/ (du|de|von) $/.test(before)) continue;
        if (/^[ -]\p{Lu}(?!\p{Lu})/u.test(after) && !/^ I\b/.test(after)) {
          continue;
        }
        if (
          lowercaseWords.has(name.toLowerCase()) &&
          SENTENCE_START.test(before)
        ) {
          continue;
        }
      }
      end = start + name.length;
      matches.push({ start, end, character });
    }
    return matches;
  };
}
