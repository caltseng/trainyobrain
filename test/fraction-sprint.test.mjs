import assert from 'node:assert/strict';
import test from 'node:test';
import { expressionLabel, fractionLabel, fractionLevels, generateFractionSprint } from '../src/fraction-sprint.ts';

const equivalent = (a, b) => a.numerator * b.denominator === b.numerator * a.denominator;

test('Hard can add mixed numbers and subtract with borrowing, exactly', () => {
  const add = generateFractionSprint('hard', undefined, () => .1);
  assert.equal(expressionLabel(add), '1 and 1 over 2 plus 1 and 1 over 3');
  assert.deepEqual(add.answer, { numerator: 17, denominator: 6 });
  assert.equal(fractionLabel(add.answer), '2 and 5 over 6');

  const queue = [0, 0, .6, 0, 0, 0, .8, .9];
  const subtract = generateFractionSprint('hard', undefined, () => queue.shift() ?? 0);
  assert.equal(expressionLabel(subtract), '2 and 1 over 2 minus 1 and 2 over 3');
  assert.equal(fractionLabel(subtract.answer), '5 over 6');
  const next = generateFractionSprint('hard', add, () => .1);
  assert.notEqual(expressionLabel(next), expressionLabel(add), 'constant randomness cannot immediately repeat a problem');
});

test('each difficulty yields four distinct choices with exactly one right answer', () => {
  let seed = 17;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const level of Object.keys(fractionLevels)) {
    const mixed = new Set();
    const operators = new Set();
    let previous;
    for (let i = 0; i < 250; i++) {
      const puzzle = generateFractionSprint(level, previous, random);
      const { left, right, operator, choices } = puzzle;
      const expected = { numerator: left.numerator * right.denominator
        + (operator === '+' ? 1 : -1) * right.numerator * left.denominator,
      denominator: left.denominator * right.denominator };
      assert.equal(left.denominator === right.denominator, level === 'easy');
      assert(expected.numerator >= 0);
      assert.equal(choices.length, 4);
      assert.equal(choices.filter((choice) => equivalent(choice, expected)).length, 1);
      assert(equivalent(puzzle.answer, expected));
      choices.forEach((choice, index) => {
        assert(choice.numerator >= 0 && choice.denominator > 0);
        assert(!choices.slice(0, index).some((other) => equivalent(choice, other)));
      });
      if (previous) assert.notEqual(expressionLabel(previous), expressionLabel(puzzle));
      previous = puzzle;
      operators.add(operator);
      mixed.add([left, right].some((value) => value.numerator > value.denominator));
    }
    assert.equal(operators.size, 2);
    assert.deepEqual(mixed, new Set(level === 'hard' ? [true, false] : [false]));
  }
});
