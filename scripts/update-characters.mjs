// Rebuilds data/characters.json from the official wiki and the site's table of
// contents. Run with `pnpm update-characters`.
//
// Only fields that are safe for a first-time reader are kept. Never add wiki
// prose, status, aliases, occupation, affiliation, classes or levels here: they
// describe the character as of the latest chapter.
import { writeFile } from 'node:fs/promises';

const API = 'https://wiki.wanderinginn.com/api.php';
const MODULE_URL =
  'https://wiki.wanderinginn.com/index.php?title=Module:Ref&action=raw';
const CONTENTS_URL = 'https://wanderinginn.com/table-of-contents/';
const OUTPUT = new URL('../data/characters.json', import.meta.url);

/**
 * Species that are evident on meeting a character. Anything else (Undead,
 * Dragon, God, Vampire...) may be a reveal, so it is left out of the card.
 * Variants such as Hobgoblin or Oldblood Drake reduce to the base species,
 * because characters can change into them during the story.
 */
const SPECIES = [
  [/^(human|humans)$/i, 'Human'],
  [/^(oldblood )?drakes?$/i, 'Drake'],
  [/^gnolls?$/i, 'Gnoll'],
  [/^antiniums?$/i, 'Antinium'],
  [/^(hob)?goblins?$/i, 'Goblin'],
  [/^(boreal )?half-el(f|ves)$/i, 'Half-Elf'],
  [/^garudas?$/i, 'Garuda'],
  [/^dullahans?$/i, 'Dullahan'],
  [/^(stitchfolk|stitch-folk|string (people|person))$/i, 'Stitchfolk'],
  [/^lizard(folk|man|woman)$/i, 'Lizardfolk'],
  [/^centaurs?$/i, 'Centaur'],
  [/^minotaurs?$/i, 'Minotaur'],
  [/^dwar(f|ves)$/i, 'Dwarf'],
  [/^fraerlings?$/i, 'Fraerling'],
  [/^half-giants?$/i, 'Half-Giant'],
];

/**
 * Characters whose wiki portrait shows a later development in their story, or
 * has a class written on it. Only the earliest portraits have been reviewed.
 */
const SPOILER_PORTRAITS = new Set([
  'Badarrow',
  'Belsc',
  'Bird',
  'Ceria Springwalker',
  'Garry',
  'Headscratcher',
  'Lism Swifttail',
  'Marian Felthof',
  'Numbtongue',
  'Olesm Swifttail',
  'ProofOfConcept Rags',
  'Rabbiteater',
  'Rags',
  'Reiss',
  'Shorthilt',
  'Skinner',
  'Teresa Atwood',
  'Toren',
  'Valceif Godfrey',
  'Yvlon Byres',
]);

/** Names that are ordinary capitalised words in the story. */
const NOT_NAMES = new Set([
  'Goblin Chieftain',
  ...(
    'Archer Armored Battle Bishop Continuum Dancer Farmer Florist Flying Fool ' +
    'Frost Goat Grass High Hunt Little Marquin Master Mister Oldest Oracle Primera ' +
    'Salted Seconda Seventh Silent Silver Sleeping Swamp Twin Twisted Worker'
  ).split(' '),
]);

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      headers: { 'user-agent': 'wandering-inn-wiki-extension index script' },
    });
    if (response.ok) return response;
    if (attempt === 4) throw new Error(`${response.status} for ${url}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
  }
}

async function* query(params) {
  let next = {};
  do {
    const search = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      ...params,
      ...next,
    });
    const body = await (await get(`${API}?${search}`)).json();
    if (body.error) throw new Error(body.error.info);
    yield* body.query?.pages ?? [];
    next = body.continue;
  } while (next);
}

const chapterPath = (url) =>
  url.match(/wanderinginn\.com\/(\d{4}\/\d\d\/\d\d\/[^/"#?\s\]]+)/)?.[1];

/** Chapter paths in reading order. */
async function loadChapters() {
  const html = await (await get(CONTENTS_URL)).text();
  const paths = [...html.matchAll(/href="([^"]+)"/g)]
    .map((match) => chapterPath(match[1]))
    .filter((path) => path && !path.endsWith('/glossary'));
  return [...new Set(paths)];
}

/** Same normalisation as cleanChapterID in the wiki's Module:Ref. */
const chapterId = (text) =>
  text
    .toUpperCase()
    .replace(/[\s()[\]\-‒–—]/g, '')
    .replace(/PT\./g, 'PT')
    .replace(/MINICHAPTER|CHAPTER|INTERLUDE|MINISTORIES/g, '');

/** The wiki's chapter names, by citation id and by path. */
async function loadChapterNames() {
  const lua = await (await get(MODULE_URL)).text();
  const pathById = new Map();
  const nameByPath = new Map();
  const entry =
    /\["([^"]+)"\]\s*=\s*\{\s*\["name"\]\s*=\s*"([^"]+)"\s*,\s*\["link"\]\s*=\s*"([^"]+)"/g;
  for (const [, id, name, link] of lua.matchAll(entry)) {
    const path = chapterPath(link);
    if (!path) continue;
    pathById.set(id, path);
    if (!nameByPath.has(path)) {
      nameByPath.set(
        path,
        name.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code)),
      );
    }
  }
  return { pathById, nameByPath };
}

/** Parses the parameters of a page's character infobox. */
function parseInfobox(text) {
  const start = text.search(/\{\{\s*infobox[ _]character/i);
  if (start < 0) return {};
  const parts = [''];
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const pair = text.slice(i, i + 2);
    if (pair === '{{' || pair === '[[') depth++;
    if (pair === '}}' || pair === ']]') depth--;
    if (depth === 0) break;
    if (/^(\{\{|\[\[|\}\}|\]\])$/.test(pair)) {
      parts[parts.length - 1] += pair;
      i++;
    } else if (text[i] === '|' && depth === 1) parts.push('');
    else parts[parts.length - 1] += text[i];
  }
  const fields = {};
  for (const part of parts.slice(1)) {
    const equals = part.indexOf('=');
    if (equals < 0) continue;
    const key = part.slice(0, equals).trim().toLowerCase().replace(/_/g, ' ');
    const value = part.slice(equals + 1).trim();
    if (value) fields[key] = value;
  }
  return fields;
}

const plainText = (wikitext = '') =>
  wikitext
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|\{\{ref\|[^}]*\}\}/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\S+ ([^\]]*)\]/g, '$1')
    .replace(/<[^>]*>|'{2,}/g, '')
    .trim();

function parseSpecies(value) {
  const text = plainText(value);
  return SPECIES.find(([pattern]) => pattern.test(text))?.[1];
}

function parseArtist(caption) {
  const artist = plainText(caption).match(/^(?:art(?:work)? )?by:? ([^\n(,]{2,40})/i);
  return artist?.[1].trim();
}

function parseImage(value) {
  const file = value
    ?.replace(/^\[\[|\]\]$/g, '')
    .replace(/^(file|image):/i, '')
    .split('|')[0]
    .trim();
  return file && /\.(png|jpe?g|webp|gif)$/i.test(file) ? file : undefined;
}

const [chapters, { pathById, nameByPath }] = await Promise.all([
  loadChapters(),
  loadChapterNames(),
]);
if (chapters.length < 800) throw new Error('Table of contents looks wrong');
const chapterIndex = new Map(chapters.map((path, index) => [path, index]));

/** Position of the earliest chapter cited, or undefined if none is known. */
function parseFirstChapter(value = '') {
  const cited = [
    ...[...value.matchAll(/\{\{(?:chl|ref|veref)\|([^}]+)\}\}/gi)].map(
      (match) => pathById.get(chapterId(match[1])),
    ),
    ...[...value.matchAll(/https?:[^\s\]]+/g)].map((match) =>
      chapterPath(match[0]),
    ),
    ...[...value.matchAll(/\[\[([^\]|]+)/g)].map((match) =>
      pathById.get(chapterId(match[1])),
    ),
  ];
  const indexes = cited
    .map((path) => chapterIndex.get(path))
    .filter((index) => index !== undefined);
  return indexes.length ? Math.min(...indexes) : undefined;
}

/**
 * Reads a character's Appearances tab, which lists every chapter they are in
 * and notes the one that names them if they start out anonymous.
 */
function parseAppearances(text) {
  const listed = text
    .split('\n')
    .map((line) => ({ line, index: parseFirstChapter(line) }))
    .filter(({ index }) => index !== undefined);
  const named = listed.filter(
    ({ line }) =>
      /\b(named|name (given|revealed))\b/i.test(line) &&
      !/\b(last|full|real|true|middle) name/i.test(line),
  );
  const earliest = (items) =>
    items.length ? Math.min(...items.map(({ index }) => index)) : undefined;
  return { first: earliest(listed), named: earliest(named) };
}

const pages = new Map();
for await (const page of query({
  generator: 'categorymembers',
  gcmtitle: 'Category:Characters',
  gcmnamespace: '0',
  gcmlimit: '50',
  prop: 'revisions|redirects',
  rvprop: 'content',
  rvslots: 'main',
  rdlimit: 'max',
})) {
  const entry = pages.get(page.title) ?? { text: '', redirects: [] };
  if (page.revisions) entry.text = page.revisions[0].slots.main.content;
  entry.redirects.push(...(page.redirects ?? []).map(({ title }) => title));
  pages.set(page.title, entry);
}

const appearances = new Map();
const tabs = [...pages.keys()].map((title) => `${title}/Appearances`);
for (let i = 0; i < tabs.length; i += 50) {
  for await (const page of query({
    titles: tabs.slice(i, i + 50).join('|'),
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
  })) {
    if (page.revisions) {
      appearances.set(
        page.title.replace(/\/Appearances$/, ''),
        parseAppearances(page.revisions[0].slots.main.content),
      );
    }
  }
}

const firstName = (title) => title.split(' ')[0];
const isPlainTitle = (title) => !/[(/:]/.test(title);
const firstNameCounts = new Map();
for (const title of pages.keys()) {
  const name = firstName(title);
  firstNameCounts.set(name, (firstNameCounts.get(name) ?? 0) + 1);
}

// A bare first name is usable if the wiki has no page for it and only one
// character has it. Where a page or redirect exists, the wiki has already
// decided who the name belongs to.
const unclaimed = [...firstNameCounts]
  .filter(([name, count]) => count === 1 && !pages.has(name))
  .map(([name]) => name);
const missing = new Set();
for (let i = 0; i < unclaimed.length; i += 50) {
  const titles = unclaimed.slice(i, i + 50).join('|');
  for await (const page of query({ titles })) {
    if (page.missing) missing.add(page.title);
  }
}

const characters = [];
const skipped = [];
for (const [title, { text, redirects }] of pages) {
  const infobox = parseInfobox(text);
  // Pages that only cite the retired first draft of volume 1, or a side story,
  // fall back to the earliest chapter cited anywhere on the page.
  const listed = appearances.get(title);
  const stated =
    listed?.first ?? parseFirstChapter(infobox['first appearance']);
  const first = listed?.named ?? stated ?? parseFirstChapter(text);
  if (first === undefined) {
    skipped.push(title);
    continue;
  }

  // Redirects made only of words in the title ("Erin"). Other redirects are
  // aliases, and linking an alias to its owner can reveal a secret identity.
  const words = new Set(title.split(' '));
  const names = [
    title,
    ...redirects.filter((name) =>
      name.split(' ').every((word) => words.has(word)),
    ),
    ...(missing.has(firstName(title)) ? [firstName(title)] : []),
  ].filter(
    (name) =>
      isPlainTitle(name) &&
      /^\p{Lu}\p{L}/u.test(name) &&
      name.length > 2 &&
      !NOT_NAMES.has(name),
  );
  if (!names.length) continue;

  const image = SPOILER_PORTRAITS.has(title)
    ? undefined
    : parseImage(infobox.image);
  characters.push({
    page: title,
    names: [...new Set(names)],
    first,
    // The card only states a first appearance that is known, and that doesn't
    // tie the name to an earlier anonymous character.
    hideFirst: first !== stated || undefined,
    species: parseSpecies(infobox.species),
    gender: /^(male|female)$/i.exec(plainText(infobox.gender))?.[1],
    image,
    artist: image && parseArtist(infobox.caption1),
  });
}
characters.sort((a, b) => a.first - b.first || (a.page < b.page ? -1 : 1));

const lines = (items) => items.map((item) => JSON.stringify(item)).join(',\n');
await writeFile(
  OUTPUT,
  `{"chapters":[\n${lines(
    chapters.map((path) => [path, nameByPath.get(path) ?? '']),
  )}\n],"characters":[\n${lines(characters)}\n]}\n`,
);
console.log(
  `${characters.length} characters, ${chapters.length} chapters. ` +
    `Skipped ${skipped.length} with no known first chapter.`,
);
if (process.argv.includes('--verbose')) console.log(skipped.join('\n'));
