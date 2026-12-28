import assert from 'node:assert/strict';
import test from 'node:test';
import { arrayArcadeCategory, arrayChoicePresets, arrayMaximumPresets, generateArrayMultiply, readArrayProfile } from '../src/array-multiply.ts';
import { arcadeStatsKey, describeCategory, loadArcadeHistory, saveArcadeRun } from '../src/arcade-stats.ts';

test('all supported arrays have one compact bank including both factors and their total', () => {
  for (const maximum of arrayMaximumPresets) {
    const size = maximum * maximum;
    for (let index = 0; index < size; index++) {
      const random = () => (index + 0.5) / size;
      for (const choiceCount of arrayChoicePresets) {
        const settings = { maximum, choiceCount };
        const puzzle = generateArrayMultiply(settings, undefined, random);
        const { rows, columns, total, choices } = puzzle;
        assert.deepEqual([rows, columns], [Math.floor(index / maximum) + 1, index % maximum + 1]);
        assert.equal(total, rows * columns);
        assert.equal(choices.length, choiceCount);
        assert(choices.every((choice, i) => Number.isInteger(choice) && choice > 0 && choice <= size
          && (i === 0 || choice > choices[i - 1])));
        assert([rows, columns, total].every((value) => choices.includes(value)));
        if (total > maximum) {
          assert(choices.some((value) => value > maximum && [rows, columns].includes(Math.abs(total - value))));
        }
        const next = generateArrayMultiply(settings, puzzle, random);
        assert.notDeepEqual([next.rows, next.columns], [rows, columns]);
      }
    }
  }
});

test('Array Multiply reads a legacy maximum and warns on damaged settings', () => {
  let raw = null;
  const storage = { getItem: () => raw };
  assert.deepEqual(readArrayProfile(storage), { maximum: 5, warning: '', saved: false });
  raw = '12';
  assert.deepEqual(readArrayProfile(storage), { maximum: 12, warning: '', saved: true });
  raw = '8';
  assert.equal(readArrayProfile(storage).maximum, 5);
  assert(readArrayProfile(storage).warning);
});

test('Arcade separates presets and keeps the existing five-choice history readable by older builds', async () => {
  const fiveKey = 'trainyobrain.array-multiply-arcade.v1';
  const legacy = JSON.stringify({
    categories: { 'multiply:5': { count: 1, bestAverage: 2000, fastestQuestion: 2000, recentAverages: [2000] } },
    recent: [{ id: '1'.padStart(32, '0'), date: 1, category: 'multiply:5', times: [2000] }],
  });
  const disk = new Map([[fiveKey, legacy]]);
  const storage = { getItem: (key) => disk.get(key) ?? null, setItem: (key, data) => disk.set(key, data) };
  const lock = { request: (_name, _options, write) => write() };
  const run = (id, maximum, choiceCount, time) => ({
    id: id.toString(16).padStart(32, '0'), date: id, category: arrayArcadeCategory({ maximum, choiceCount }), times: [time],
  });
  assert.equal((await saveArcadeRun(run(2, 5, 6, 1000), storage, lock)).best, false);
  assert.equal((await saveArcadeRun(run(3, 5, 4, 900), storage, lock)).best, false);
  assert.equal(disk.get(fiveKey), legacy);
  assert.equal((await saveArcadeRun(run(4, 12, 6, 800), storage, lock)).best, false);
  assert.equal((await saveArcadeRun(run(5, 5, 5, 1500), storage, lock)).best, true);
  assert((await saveArcadeRun(run(6, 5, 7, 1000), storage, lock)).warning);
  const choicesKey = 'trainyobrain.array-multiply-choices-arcade.v1';
  const beforeEight = disk.get(choicesKey);
  assert.equal((await saveArcadeRun(run(7, 5, 8, 700), storage, lock)).best, false);
  assert.equal(disk.get(choicesKey), beforeEight, 'older builds that know 4 and 6 choices can still read their history');
  assert.equal(disk.has(arcadeStatsKey), false);
  const { history } = loadArcadeHistory(storage);
  assert.equal(history.categories['multiply:5'].bestAverage, 1500);
  assert.equal(history.categories['multiply:5'].count, 2);
  assert.equal(history.categories['multiply:5:4'].bestAverage, 900);
  assert.equal(history.categories['multiply:5:6'].bestAverage, 1000);
  assert.equal(history.categories['multiply:5:8'].bestAverage, 700);
  assert.equal(history.categories['multiply:12:6'].bestAverage, 800);
  assert.equal(describeCategory('multiply:5:4').label, 'Max number: 5 / 4 choices');
  assert.equal(describeCategory('multiply:5:8').label, 'Max number: 5 / 8 choices');
  assert.equal(history.recent.length, 6);
});
