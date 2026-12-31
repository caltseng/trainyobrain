import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { firstLetterWords } from '../src/first-letter-words.ts';
import { drawFirstLetter } from '../src/first-letter.ts';

test('all 250 First Letter words have distinct local, text-free SVG artwork', () => {
  const art = new URL('../public/first-letter/', import.meta.url);
  const words = firstLetterWords.map(([word]) => word);
  assert.equal(words.length, 250);
  assert.equal(new Set(words).size, words.length);
  assert(words.every((word) => /^[a-z]+(?:[ -][a-z]+)*$/.test(word)));
  const files = words.map((word) => `${word.replaceAll(' ', '-')}.svg`);
  assert.deepEqual(readdirSync(art).filter((file) => file.endsWith('.svg')).sort(), files.sort());
  const images = files.map((file) => readFileSync(new URL(file, art), 'utf8'));
  assert.equal(new Set(images.map((svg) => svg.replace(/\s+/g, ''))).size, words.length);
  for (const svg of images) {
    assert.match(svg, /^<svg\s[^>]*\bviewBox=/);
    assert.match(svg, /<(?:path|circle|ellipse|rect|line|polygon)\b/);
    assert.doesNotMatch(svg, /<(?:text|image|foreignObject|use)\b|\bhref\s*=|url\(/i);
  }
});

test('chooses whole opening combos, preferring longer ones, and keeps ordinary initials', () => {
  const examples = [
    ['shrimp', 'Shr'], ['trumpet', 'Tr'], ['ship', 'Sh'], ['thumb', 'Th'], ['sloth', 'Sl'],
    ['strawberry', 'Str'], ['thread', 'Thr'], ['apple', 'A'], ['scissors', 'S'], ['cat', 'C'],
    ['shrimp', 'Shr'], ['strawberry', 'Str'], ['thread', 'Thr'],
  ];
  for (const [word, expected] of examples) {
    const excluded = new Set(firstLetterWords.map(([name]) => name).filter((name) => name !== word));
    const prompt = drawFirstLetter(excluded, () => 0);
    assert.equal(prompt.word, word);
    assert.equal(prompt.answer, expected, word);
  }
});

test('the net picture does not offer F for the plausible name fishing net', () => {
  const excluded = new Set(firstLetterWords.map(([name]) => name).filter((name) => name !== 'net'));
  for (const value of [0, 0.17, 0.5, 0.99]) {
    const { word, answer, choices } = drawFirstLetter(excluded, () => value);
    assert.equal(word, 'net');
    assert.equal(answer, 'N');
    assert.equal(new Set(choices).size, 3);
    assert(choices.includes('N'));
    assert(!choices.includes('F'), `net offered ${choices} at ${value}`);
  }
});

test('every prompt can be drawn without repeats and has three unambiguous choices', () => {
  const used = new Set();
  const positions = new Set();
  const random = (() => {
    let seed = 5871;
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  })();
  const alternates = new Map(firstLetterWords);
  for (const _ of firstLetterWords) {
    const { word, answer, choices } = drawFirstLetter(used, random);
    assert(!used.has(word));
    used.add(word);
    assert(word.startsWith(answer.toLowerCase()));
    assert.equal(choices.length, 3);
    assert.equal(new Set(choices.map((choice) => choice[0])).size, 3);
    assert(choices.every((choice) => /^[A-Z][a-z]{0,2}$/.test(choice)));
    assert(choices.includes(answer));
    for (const choice of choices.filter((choice) => choice !== answer)) {
      assert(!alternates.get(word)?.includes(choice[0]), `${word} should not offer ${choice} for a plausible alternate name`);
    }
    positions.add(choices.indexOf(answer));
  }
  assert.equal(positions.size, 3);
  assert.throws(() => drawFirstLetter(used), /No unused/);
});
