import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { picturePickArcadeCategory, picturePickSet } from '../src/picture-pick.ts';
import { lobbyDifficulty } from '../src/lobby-difficulty.ts';

test('Picture Pick exhausts the local picture bank before repeating, with four distinct choices', () => {
  const prompts = picturePickSet(99, () => 0);
  const firstRepeat = prompts.findIndex(({ word }, i) => prompts.slice(0, i).some((entry) => entry.word === word));
  assert(firstRepeat >= 24);
  assert.equal(new Set(prompts.slice(0, firstRepeat).map(({ category }) => category)).size, 5);
  assert.equal(new Set(prompts.slice(firstRepeat, firstRepeat * 2).map(({ word }) => word)).size, firstRepeat);
  for (const { word, description, choices } of prompts) {
    assert.equal(new Set(choices).size, 4);
    assert.equal(choices.filter((choice) => choice === word).length, 1);
    assert(!new RegExp(`\\b${word}\\b`, 'i').test(description));
    assert(existsSync(new URL(`../public/first-letter/${word}.svg`, import.meta.url)), `Missing art for ${word}`);
  }
});

test('Picture Pick shuffles the prompt order and correct answer positions', () => {
  const a = picturePickSet(24, () => 0);
  const b = picturePickSet(24, () => 0.999);
  assert.notDeepEqual(a.map(({ word }) => word), b.map(({ word }) => word));
  const matching = b.find(({ word }) => word === a[0].word);
  assert(matching);
  assert.notEqual(a[0].choices.indexOf(a[0].word), matching.choices.indexOf(matching.word));
});

test('Picture Pick difficulties keep one correct word and the requested number of distinct choices', () => {
  for (const count of [2, 3, 4]) {
    const prompts = picturePickSet(56, () => 0.3, count);
    assert.equal(new Set(prompts.slice(0, 28).map(({ word }) => word)).size, 28);
    for (const { word, choices } of prompts) {
      assert.equal(choices.length, count);
      assert.equal(new Set(choices).size, count);
      assert.equal(choices.filter((choice) => choice === word).length, 1);
    }
    let saved;
    const presets = lobbyDifficulty('picturepick', { picturepick: count }, (id, edit) => {
      saved = [id, edit(count)];
      return '';
    });
    assert.deepEqual(presets.map(({ selected }) => selected), [2, 3, 4].map((value) => value === count));
    presets[0].save();
    assert.deepEqual(saved, ['picturepick', 2]);
  }
  assert.equal(picturePickArcadeCategory(4), 'picturepick', 'existing four-choice records keep their category');
});
