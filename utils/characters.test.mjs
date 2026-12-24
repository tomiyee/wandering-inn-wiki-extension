import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  chapterPosition,
  createMatcher,
  firstSeen,
} from './characters.ts';

const data = JSON.parse(
  readFileSync(new URL('../data/characters.json', import.meta.url), 'utf8'),
);
const LATEST = data.chapters.length;

function find(text, position = LATEST, chapterText = text) {
  return createMatcher(data, position, chapterText)(text).map(
    ({ start, end, character }) => [text.slice(start, end), character.page],
  );
}

test('finds full names, first names and possessives', () => {
  assert.deepEqual(find('Then Erin’s friend met Relc Grasstongue.'), [
    ['Erin', 'Erin Solstice'],
    ['Relc Grasstongue', 'Relc Grasstongue'],
  ]);
});

test('matches either apostrophe style', () => {
  assert.equal(find("It was Az'kerash.").length, 1);
  assert.equal(find('It was Az’kerash.').length, 1);
});

test('ignores words that only contain a name', () => {
  assert.deepEqual(find('Erinaceous Relcs'), []);
});

test('ignores names inside [Skills]', () => {
  assert.deepEqual(find('She used [Erin’s Gambit] and left.'), []);
});

test('ignores part of a longer unknown name', () => {
  assert.deepEqual(find('She met Erin Brockovich there.'), []);
});

test('ignores characters who have not been introduced yet', () => {
  const chess = 'He moved Pawn to E4.';
  const introduced = data.characters.find(({ page }) => page === 'Pawn').first;
  assert.deepEqual(find(chess, introduced - 1), []);
  assert.equal(find(chess, introduced).length, 1);
});

test('skips sentence starts for names that are also words', () => {
  const chapter = 'Bird saw a bird. Then Bird waved.';
  assert.deepEqual(find(chapter), [['Bird', 'Bird']]);
  assert.equal(createMatcher(data, LATEST, chapter)(chapter)[0]?.start, 22);
});

test('places chapters in reading order', () => {
  assert.equal(chapterPosition('/2017/03/03/rw1-00/', data), 0);
  assert.equal(chapterPosition('/2099/01/01/11-00/', data), LATEST);
  assert.equal(chapterPosition('/2016/07/27/1-00/', data), undefined);
  assert.equal(chapterPosition('/table-of-contents/', data), undefined);
});

test('the index holds only reviewed fields and species', () => {
  const allowed = new Set(
    'page names first hideFirst species gender image artist'.split(' '),
  );
  for (const character of data.characters) {
    for (const key of Object.keys(character)) assert.ok(allowed.has(key), key);
    assert.ok(character.first < LATEST);
    // Class names are written in brackets. Other markup means bad parsing.
    assert.doesNotMatch(character.artist ?? '', /[[\]{}|&<]/, character.page);
    assert.doesNotMatch(firstSeen(character, data) ?? '', /[{}|&<]/);
  }
  const rags = data.characters.find(({ page }) => page === 'Rags');
  assert.equal(rags.species, 'Goblin');
  assert.equal(rags.image, undefined);
});
