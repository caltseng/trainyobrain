import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { picturePickSet } from '../src/picture-pick.ts';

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
