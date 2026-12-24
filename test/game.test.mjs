import assert from 'node:assert/strict';
import test from 'node:test';
import { findCombination, generateBoard, levels, modes } from '../src/board.ts';
import { createGame, findGroup, groupedTotal, selectTile, submitAnswer, sum, undoGroup } from '../src/game.ts';
import { initialPreferences, initialRecords, readProfile, recordAnswer, recordBoard, saveBoardProfile } from '../src/profile.ts';
import { beatsBest } from '../src/timing.ts';

function randomFor(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

for (const [level, { size, max, target }] of Object.entries(levels)) {
  test(`${level} generates shuffled, solvable boards in both modes`, () => {
    for (const mode of Object.keys(modes)) {
      const variants = new Set();
      for (let seed = 0; seed < 100; seed++) {
        const tiles = generateBoard(level, mode, randomFor(seed));
        variants.add(tiles.join(','));
        assert.equal(tiles.length, size ** 2);
        assert(tiles.every((tile) => Number.isInteger(tile) && tile >= 1 && tile <= max));
        const leftover = sum(tiles) % target;
        if (mode === 'perfect') assert.equal(leftover, 0);
        else assert(leftover >= 2 && leftover < target);

        // Test an optimal solution independently of the visible hint order.
        const unsolvable = new Set();
        const sort = (values) => [...values].sort((a, b) => a - b);
        const subsets = (values, start, missing, picks, solve) => {
          if (!missing) return solve(values.filter((_, index) => !picks.includes(index)));
          for (let index = start; index < values.length && values[index] <= missing; index++) {
            if (index > start && values[index] === values[index - 1]) continue;
            if (subsets(values, index + 1, missing - values[index], [...picks, index], solve)) return true;
          }
          return false;
        };
        const solve = (values) => {
          if (sum(values) === leftover) return true;
          const key = values.join(',');
          if (unsolvable.has(key)) return false;
          if (!subsets(values, 0, target, [], solve)) {
            unsolvable.add(key);
            return false;
          }
          return true;
        };
        assert(sum(tiles) - leftover >= 2 * target && solve(sort(tiles)), `unsolvable board: ${tiles}`);
      }
      assert(variants.size >= 90);
    }
  });
}

test('hints use distinct, non-adjacent positions and handle gaps, duplicates, and 20', () => {
  assert.deepEqual(findCombination([4, null, 2, null, 4], 10), [0, 2, 4]);
  assert.equal(findCombination([5, null, 1], 10), null);
  assert.deepEqual(findCombination([null, 20], 20), [1]);
});

test('over-target picks can be deselected into a group; undo restores its exact slots', () => {
  const start = createGame([8, 4, 2, 1], 10);
  const over = [0, 1, 2].reduce(selectTile, start);
  assert.deepEqual(over.selected, [0, 1, 2]);
  assert.equal(groupedTotal(over), 0);
  const banked = selectTile(over, 1);
  assert.deepEqual(banked.tiles, [null, 4, null, 1]);
  assert.equal(groupedTotal(banked), 10);
  assert.equal(banked.phase, 'total');
  assert.deepEqual(banked.groups, [
    [
      { index: 0, value: 8 },
      { index: 2, value: 2 },
    ],
  ]);
  assert.equal(selectTile(banked, 0), banked, 'used tiles cannot be selected again');
  assert.deepEqual(undoGroup(banked), start);
});

test('alternate groups can leave more than a target ungroupable, without blocking completion', () => {
  const start = createGame([1, 9, 2, 8, 4, 7, 5, 5], 10);
  const leftover = [0, 2, 5, 6, 7].reduce(selectTile, start);
  assert.equal(leftover.phase, 'total');
  assert.deepEqual(leftover.tiles, [null, 9, null, 8, 4, null, null, null]);
  const picked = [1, 3, 4].reduce(selectTile, leftover);
  assert.deepEqual(picked.selected, [1, 3, 4]);
  assert.equal(picked.groups, leftover.groups, 'a non-multiple must not bank another group');
  assert.deepEqual(selectTile(picked, 3).selected, [1, 4]);
  for (const wrong of ['', '2e1', '020.0', '21', '20']) assert.equal(submitAnswer(leftover, wrong), leftover);
  assert.deepEqual(undoGroup(leftover).tiles, [null, 9, null, 8, 4, null, 5, 5]);
  assert.equal(submitAnswer(leftover, '41').phase, 'finished');
});

test('a remaining group of 20 is playable and counts its full value on a target-10 board', () => {
  const start = createGame([9, 6, 5, 8, 2], 10);
  const remaining = [3, 4].reduce(selectTile, start);
  assert.equal(remaining.phase, 'grouping');
  assert.deepEqual(findGroup(remaining.tiles, 10), [0, 1, 2]);
  const banked = [0, 1, 2].reduce(selectTile, remaining);
  assert.equal(banked.phase, 'total');
  assert.equal(groupedTotal(banked), 30);
  assert.equal(submitAnswer(banked, '20'), banked);
  assert.equal(submitAnswer(banked, '30').phase, 'finished');
  assert.deepEqual(undoGroup(banked), remaining);
});

test('advanced groups use multiples of 20, not multiples of 10', () => {
  const start = createGame([16, 14, 10], 20);
  const picks = [0, 1].reduce(selectTile, start);
  assert.deepEqual(picks.selected, [0, 1]);
  assert.equal(groupedTotal(selectTile(picks, 2)), 40);
});

test('an empty board goes straight to the typed total, using the active target', () => {
  const game = [0, 2, 1, 3].reduce(selectTile, createGame([9, 7, 11, 13], 20));
  assert.equal(game.phase, 'total');
  assert.equal(groupedTotal(game), 40);
  assert.equal(submitAnswer(game, '20'), game);
  assert.equal(submitAnswer(game, '40').phase, 'finished');
});

test('a player can bank their own group of 20 using repeated values on distinct tiles', () => {
  const start = createGame([6, 14, 6, 8], 20);
  const picks = [0, 2].reduce(selectTile, start);
  assert.deepEqual(picks.selected, [0, 2]);
  const banked = selectTile(picks, 3);
  assert.deepEqual(
    banked.groups[0].map(({ value }) => value),
    [6, 6, 8],
  );
  assert.equal(submitAnswer(banked, '34').phase, 'finished');
});

test('a total can be checked before or during grouping and still includes banked tiles', () => {
  const start = createGame([8, 2, 7, 3, 5], 10);
  assert.equal(submitAnswer(start, '25').phase, 'finished');

  const partial = [0, 1, 2].reduce(selectTile, start);
  assert.equal(partial.phase, 'grouping');
  assert.equal(submitAnswer(partial, '15'), partial, 'the remaining tiles alone are not the total');
  const finished = submitAnswer(partial, '25');
  assert.equal(finished.phase, 'finished');
  assert.deepEqual(finished.selected, []);
});

test('practice and challenge update the same bests, split by board settings and measured task', () => {
  const practice = recordBoard(initialRecords, initialPreferences, 3, 4000);
  const settings = { ...initialPreferences, timed: true };
  const slower = recordBoard(practice, settings, 4, 6000);
  assert.equal(slower.best['easy:leftovers:board'], 4000);
  const faster = recordBoard(slower, settings, 4, 3500);
  const perfect = recordBoard(faster, { ...settings, mode: 'perfect' }, 5, 7000);
  const leftovers = recordAnswer(perfect, initialPreferences, 'leftovers', 2200);
  const total = recordAnswer(leftovers, initialPreferences, 'total', 1300);
  assert.deepEqual(total, {
    boards: 4,
    groups: 16,
    best: {
      'easy:leftovers:board': 3500,
      'easy:perfect:board': 7000,
      'easy:leftovers:leftovers': 2200,
      'easy:leftovers:total': 1300,
    },
  });
});

test('only beating an earlier saved time is a personal best', () => {
  const times = { 'easy:leftovers:board': 5000 };
  assert.equal(beatsBest({}, 'easy:leftovers:board', 9000), false, 'a first time quietly sets the mark');
  assert.equal(beatsBest(times, 'hard:leftovers:board', 1000), false, 'other settings have no earlier time');
  assert.equal(beatsBest(times, 'easy:leftovers:board', 4999), true, 'a better time');
  assert.equal(beatsBest(times, 'easy:leftovers:board', 5000), false, 'an equal time');
  assert.equal(beatsBest(times, 'easy:leftovers:board', 5001), false, 'a slower time');
  assert.equal(beatsBest({ toString: 1 }, 'toString', 0), true, 'categories are own keys only');
  assert.equal(beatsBest({}, 'toString', 0), false);
});

test('GridSum resets unmarked legacy sound values but preserves explicit choices and records', () => {
  const preferences = { level: 'hard', mode: 'perfect', timed: true };
  const records = { boards: 3, groups: 7, best: {} };
  assert.equal(readProfile({ getItem: () => null }).preferences.sound, true);
  const read = (sound) => readProfile({ getItem: () => JSON.stringify({ preferences: { ...preferences, ...sound }, records }) });
  for (const sound of [undefined, false, true]) {
    assert.deepEqual(read({ sound }), { preferences: { ...preferences, sound: true }, records, warning: '' });
  }
  for (const sound of [false, true]) {
    const choice = { sound, soundChosen: true };
    assert.deepEqual(read(choice), { preferences: { ...preferences, ...choice }, records, warning: '' });
  }
});

test('GridSum board saves keep the latest sound choice and leave unreadable saves untouched', () => {
  const key = 'trainyobrain.make-10.v1';
  const disk = new Map();
  const storage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  const records = { boards: 3, groups: 7, best: {} };
  disk.set(key, JSON.stringify({
    preferences: { level: 'easy', mode: 'leftovers', timed: false, sound: false, soundChosen: true },
    records,
  }));
  // Another tab's stale sound value is not a board setting and must not be written.
  const result = saveBoardProfile(
    { level: 'hard', mode: 'perfect', timed: true, sound: true },
    (latest) => ({ ...latest, boards: latest.boards + 1 }),
    storage,
  );
  assert.equal(result.status, 'saved');
  assert.deepEqual(result.previous, records);
  assert.deepEqual(JSON.parse(disk.get(key)), {
    preferences: { level: 'hard', mode: 'perfect', timed: true, sound: false, soundChosen: true },
    records: { ...records, boards: 4 },
  });

  for (const unreadable of ['{', '{"preferences":null,"records":{"boards":7}}']) {
    disk.set(key, unreadable);
    const skipped = saveBoardProfile({ level: 'easy' }, (latest) => ({ ...latest, boards: latest.boards + 1 }), storage);
    assert.deepEqual(skipped, { status: 'unreadable', warning: 'Saved progress could not be loaded.' });
    assert.equal(disk.get(key), unreadable);
  }

  disk.delete(key);
  const failing = { getItem: storage.getItem, setItem: () => { throw new Error('full'); } };
  assert.equal(saveBoardProfile({ level: 'hard' }, undefined, failing).status, 'failed');
});