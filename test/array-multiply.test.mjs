import assert from 'node:assert/strict';
import test from 'node:test';
import { arrayMaximumPresets, generateArrayMultiply, readArrayProfile, saveArrayMaximum } from '../src/array-multiply.ts';
import { arcadeStatsKey, loadArcadeHistory, saveArcadeRun } from '../src/arcade-stats.ts';

test('all supported arrays have distinct choices with both factor orders and their total', () => {
  for (const maximum of arrayMaximumPresets) {
    const size = maximum * maximum;
    const firstPositions = new Set();
    for (let index = 0; index < size; index++) {
      const puzzle = generateArrayMultiply(maximum, undefined, () => (index + 0.5) / size);
      const { rows, columns, total, firstChoices, forRows, forColumns, totalChoices } = puzzle;
      assert.deepEqual([rows, columns], [Math.floor(index / maximum) + 1, index % maximum + 1]);
      for (const [choices, valid, limit] of [
        [firstChoices, [rows, columns], maximum], [forRows, [rows], maximum],
        [forColumns ?? forRows, [columns], maximum], [totalChoices, [rows * columns], size],
      ]) {
        assert.equal(choices.length, 3);
        assert.equal(new Set(choices).size, 3);
        assert(choices.every((choice) => choice > 0 && choice <= limit));
        assert(valid.every((value) => choices.includes(value)));
      }
      assert.equal(total, rows * columns);
      if (rows === 2 && columns === 3) {
        for (const offset of [0.1, 0.4, 0.9]) {
          let first = true;
          const next = generateArrayMultiply(maximum, undefined, () => {
            if (!first) return offset;
            first = false;
            return (index + 0.5) / size;
          });
          firstPositions.add(next.firstChoices.indexOf(2));
        }
      }
      const next = generateArrayMultiply(maximum, puzzle, () => (index + 0.5) / size);
      assert.notDeepEqual([next.rows, next.columns], [rows, columns]);
    }
    assert.equal(firstPositions.size, 3);
  }
});

test('Array Multiply remembers a valid maximum and warns on damaged settings', () => {
  let raw = null;
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  assert.deepEqual(readArrayProfile(storage), { maximum: 5, warning: '' });
  assert(saveArrayMaximum(12, storage));
  assert.deepEqual(readArrayProfile(storage), { maximum: 12, warning: '' });
  raw = '8';
  assert.equal(readArrayProfile(storage).maximum, 5);
  assert(readArrayProfile(storage).warning);
});

test('Arcade max-number presets do not share records or write to the legacy history key', async () => {
  const disk = new Map();
  const storage = { getItem: (key) => disk.get(key) ?? null, setItem: (key, data) => disk.set(key, data) };
  const lock = { request: (_name, _options, write) => write() };
  const run = (id, maximum, time) => ({
    id: id.toString(16).padStart(32, '0'), date: id, category: `multiply:${maximum}`, times: [time],
  });
  assert.equal((await saveArcadeRun(run(1, 5, 2000), storage, lock)).best, false);
  assert.equal((await saveArcadeRun(run(2, 12, 1000), storage, lock)).best, false);
  assert.equal((await saveArcadeRun(run(3, 5, 1500), storage, lock)).best, true);
  assert((await saveArcadeRun(run(4, 8, 1000), storage, lock)).warning);
  assert.equal(disk.has(arcadeStatsKey), false);
  const { history } = loadArcadeHistory(storage);
  assert.equal(history.categories['multiply:5'].bestAverage, 1500);
  assert.equal(history.categories['multiply:12'].bestAverage, 1000);
});
