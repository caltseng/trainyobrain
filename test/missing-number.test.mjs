import assert from 'node:assert/strict';
import test from 'node:test';
import { generateMissingNumber, missingNumberCategory } from '../src/missing-number.ts';
import { arcadeStatsKey, loadArcadeHistory, resetArcadeHistory, saveArcadeRun } from '../src/arcade-stats.ts';

test('all counting sequences have one in-range answer, a distinct distractor and either answer position', () => {
  for (let start = 1; start <= 8; start++) {
    for (const side of [0, 1]) {
      for (let distractor = 0; distractor < 7; distractor++) {
        const rolls = [(start - 0.5) / 8, (distractor + 0.5) / 7, (side + 0.5) / 2];
        const puzzle = generateMissingNumber(undefined, () => rolls.shift());
        assert.equal(puzzle.start, start);
        assert.equal(puzzle.choices.length, 2);
        assert.equal(puzzle.choices[side], start + 1);
        const wrong = puzzle.choices[1 - side];
        assert(wrong >= 1 && wrong <= 10);
        assert(wrong < start || wrong > start + 2);
      }
    }
  }
});

test('a full 99-round game can draw a different sequence on every advance', () => {
  let previous = generateMissingNumber(undefined, () => 0);
  for (let round = 2; round <= 99; round++) {
    const next = generateMissingNumber(previous, () => 0);
    assert.notEqual(next.start, previous.start);
    previous = next;
  }
});

test('Missing Number stats are visible and resettable without altering legacy saved runs', async () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const locks = { request: async (_name, _options, callback) => callback() };
  const legacy = { id: '1'.repeat(32), date: 1, category: 'frame:10:count', times: [100] };
  const missing = { id: '2'.repeat(32), date: 2, category: missingNumberCategory, times: [200, 300] };
  assert.equal((await saveArcadeRun(legacy, storage, locks)).warning, '');
  const original = storage.getItem(arcadeStatsKey);
  assert.equal((await saveArcadeRun(missing, storage, locks)).warning, '');
  assert.equal(storage.getItem(arcadeStatsKey), original);
  assert.deepEqual(loadArcadeHistory(storage).history.recent, [missing, legacy]);
  assert.equal(loadArcadeHistory(storage).history.categories[missingNumberCategory].bestAverage, 250);
  assert.equal((await resetArcadeHistory(storage, locks)).warning, '');
  assert.deepEqual(loadArcadeHistory(storage).history, { categories: {}, recent: [] });
});
