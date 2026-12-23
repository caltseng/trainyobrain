import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultQuicksumSettings, generateQuicksum } from '../src/quicksum.ts';

test('Quicksum shows three addends up to nine by default and shuffles four unique answers', () => {
  let seed = 12;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const positions = new Set();
  const ranks = new Set();
  for (let i = 0; i < 32; i++) {
    const { numbers, total, choices } = generateQuicksum(defaultQuicksumSettings, random);
    assert.equal(numbers.length, 3);
    assert(numbers.every((value) => Number.isInteger(value) && value >= 1 && value <= 9));
    assert.equal(
      total,
      numbers.reduce((a, b) => a + b),
    );
    assert.equal(choices.length, 4);
    assert.equal(new Set(choices).size, 4);
    assert(choices.includes(total));
    positions.add(choices.indexOf(total));
    ranks.add(choices.filter((choice) => choice < total).length);
  }
  assert(positions.size > 1, 'the correct answer should not always occupy the same position');
  assert.equal(ranks.size, 4, 'the correct answer can have any rank when sorted by value');
});

test('Quicksum generates valid choices even with the smallest possible sum', () => {
  for (const sample of [0, 0.999]) {
    const { numbers, choices } = generateQuicksum({ addends: 2, maximum: 1 }, () => sample);
    assert.deepEqual(numbers, [1, 1]);
    assert.equal(choices.length, 4);
    assert.equal(new Set(choices).size, 4);
    assert(choices.includes(2));
    assert(choices.every((value) => Number.isInteger(value) && value > 0));
  }
});

test('Quicksum honors the configured upper bound and rejects invalid settings', () => {
  const problem = generateQuicksum({ addends: 8, maximum: 100 }, () => 0.999);
  assert.deepEqual(problem.numbers, Array(8).fill(100));
  assert(problem.choices.includes(800));
  assert.throws(() => generateQuicksum({ addends: 1, maximum: 9 }), RangeError);
  assert.throws(() => generateQuicksum({ addends: 4, maximum: 9.5 }), RangeError);
});
