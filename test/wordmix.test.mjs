import assert from 'node:assert/strict';
import test from 'node:test';
import { generateWordMix, maxWordLength, minWordLength } from '../src/wordmix.ts';

test('each maximum offers varied puzzles at that length and allows shorter words', () => {
  for (let maximum = minWordLength; maximum <= maxWordLength; maximum++) {
    const seen = new Set();
    for (let i = 0; i < 250; i++) {
      const { word, clue, letters } = generateWordMix(maximum, undefined, () => i / 250);
      assert.ok(word.length <= maximum);
      assert.ok(clue.length > 0);
      assert.deepEqual([...letters].sort(), [...word].sort());
      assert.notEqual(letters.join(''), word);
      seen.add(word);
    }
    assert.ok([...seen].filter((word) => word.length === maximum).length >= 8);
    if (maximum > minWordLength) assert.ok([...seen].some((word) => word.length < maximum));
  }
  for (const invalid of [2, 4.5, 8, NaN]) assert.throws(() => generateWordMix(invalid), RangeError);
});

test('clues distinguish anagrams, and consecutive rounds cannot repeat the word', () => {
  const puzzles = Array.from({ length: 100 }, (_, i) => generateWordMix(3, undefined, () => i / 100));
  const pat = puzzles.find(({ word }) => word === 'PAT');
  const tap = puzzles.find(({ word }) => word === 'TAP');
  assert.deepEqual([...pat.word].sort(), [...tap.word].sort());
  assert.match(pat.clue, /flat hand/);
  assert.match(tap.clue, /knock/);
  const first = generateWordMix(7, undefined, () => 0.99999);
  assert.ok(new Set(first.letters).size < first.word.length, 'repeated letters are preserved even in the identity fallback');
  assert.notEqual(first.letters.join(''), first.word);
  assert.notEqual(generateWordMix(7, first.word, () => 0.99999).word, first.word);
});
