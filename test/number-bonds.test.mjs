import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bondCategory,
  findBonds,
  generateBonds,
  petalGeometry,
  readBondProfile,
  recordBond,
  saveBondProfile,
  selectBondTile,
  updateBondProfile,
} from '../src/number-bonds.ts';

function randomSeed(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// Independently count position triples, checking all three possible sum roles.
function countBonds(values) {
  let count = 0;
  for (let a = 0; a < values.length; a++)
    for (let b = a + 1; b < values.length; b++)
      for (let c = b + 1; c < values.length; c++)
        if (
          values[a] + values[b] === values[c] ||
          values[a] + values[c] === values[b] ||
          values[b] + values[c] === values[a]
        )
          count++;
  return count;
}

test('all supported settings generate exactly one global position triple, or explicitly report infeasibility', () => {
  for (let tiles = 3; tiles <= 8; tiles++) {
    for (let maximum = 3; maximum <= 100; maximum++) {
      for (const seed of [0, 1, 15, 42, 9001]) {
        const result = generateBonds({ tiles, maximum }, randomSeed(seed));
        if (maximum < 2 * tiles - 3) {
          assert.match(result.error, /need a maximum of at least/);
          assert.equal(result.values, undefined);
          continue;
        }
        assert.equal(result.error, undefined);
        assert.equal(result.values.length, tiles);
        assert.equal(new Set(result.values).size, tiles);
        assert(result.values.every((value) => Number.isInteger(value) && value >= 1 && value <= maximum));
        assert.equal(countBonds(result.values), 1, JSON.stringify({ tiles, maximum, seed, result }));
        assert.equal(countBonds(result.bond.map((i) => result.values[i])), 1);
        assert.deepEqual(findBonds(result.values), [result.bond]);
      }
    }
  }
});

test('small infeasible boundaries have no overlooked distinct-value solution', () => {
  for (let tiles = 3; tiles <= 8; tiles++) {
    const maximum = 2 * tiles - 4;
    function check(values, from) {
      if (values.length === tiles) {
        assert.notEqual(countBonds(values), 1, JSON.stringify(values));
        return;
      }
      for (let value = from; value <= maximum; value++) check([...values, value], value + 1);
    }
    check([], 1);
  }
});

test('constant random streams terminate with verified boards at both bounds', () => {
  for (const tiles of [3, 4, 5, 6, 7, 8]) {
    for (const maximum of [2 * tiles - 3, 20, 100]) {
      for (const value of [0, 0.999999]) {
        let calls = 0;
        const result = generateBonds({ tiles, maximum }, () => {
          assert(++calls < 3000, 'generation exceeded its finite construction budget');
          return value;
        });
        assert.equal(countBonds(result.values), 1);
      }
    }
  }
  for (const settings of [
    { tiles: 2, maximum: 20 },
    { tiles: 9, maximum: 20 },
    { tiles: 5, maximum: 2 },
    { tiles: 5, maximum: 101 },
    { tiles: 5, maximum: 4.5 },
    { tiles: 5, maximum: NaN },
  ]) {
    assert.match(generateBonds(settings).error, /Choose/);
  }
});

test('position triples do not double-count reversed addends, including repeated values', () => {
  assert.deepEqual(findBonds([3, 1, 2]), [[0, 1, 2]]);
  assert.deepEqual(findBonds([1, 1, 2]), [[0, 1, 2]]);
  assert.equal(findBonds([1, 1, 2, 2]).length, 2);
  assert.equal(findBonds([1, 2, 3, 4, 5]).length, 4);
});

test('only the correct three tiles succeed in every selection order; mistakes remain correctable', () => {
  const initial = { values: [9, 1, 13, 3, 2], selected: [], solved: false, retried: false };
  for (const order of [
    [1, 3, 4],
    [1, 4, 3],
    [3, 1, 4],
    [3, 4, 1],
    [4, 1, 3],
    [4, 3, 1],
  ]) {
    let round = initial;
    for (const i of order.slice(0, 2)) {
      round = selectBondTile(round, i);
      assert.equal(round.solved, false);
    }
    round = selectBondTile(round, order[2]);
    assert.equal(round.solved, true);
    assert.equal(selectBondTile(round, 0), round, 'solved round rejects more input');
  }
  assert.deepEqual(selectBondTile(selectBondTile(initial, 0), 0).selected, []);
  let wrong = [0, 1, 2].reduce(selectBondTile, initial);
  assert.equal(wrong.solved, false);
  assert.equal(wrong.retried, true);
  wrong = selectBondTile(wrong, 3);
  assert.deepEqual(wrong.selected, [3]);
  wrong = [1, 4].reduce(selectBondTile, wrong);
  assert.equal(wrong.solved, true);
  assert.equal(wrong.retried, true);
  for (const index of [-1, 5, 0.5]) assert.equal(selectBondTile(initial, index), initial);
});

test('petals stay apart, inside the flower and touch-sized on a 304px phone board', () => {
  for (let count = 3; count <= 8; count++) {
    const { width, length, radius, inner } = petalGeometry(count);
    assert(Math.abs(radius - length / 2 - inner) < 1e-12);
    assert(Math.atan(width / 2 / inner) < Math.PI / count, `${count} petals touch near the center`);
    assert(inner + length <= 0.47);
    assert(length > width, `${count} petals should be longer than wide`);
    assert(width * 304 >= 44);
  }
});

test('fresh visits default to Petals, layout is saved, older profiles load as Rows with records intact, and layouts share records', () => {
  assert.deepEqual(readBondProfile({ getItem: () => null }).settings, { tiles: 5, maximum: 10, layout: 'petals' });
  const best = { '5:20': 1000, '8:13': 2500 };
  const older = JSON.stringify({ settings: { tiles: 8, maximum: 13 }, best });
  assert.deepEqual(readBondProfile({ getItem: () => older }), {
    settings: { tiles: 8, maximum: 13, layout: 'rows' },
    best,
    warning: '',
  });
  const unknown = JSON.stringify({ settings: { tiles: 8, maximum: 13, layout: 'spiral' }, best });
  assert.deepEqual(readBondProfile({ getItem: () => unknown }).settings, { tiles: 8, maximum: 13, layout: 'rows' });
  assert.deepEqual(readBondProfile({ getItem: () => unknown }).best, best);

  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const petals = { tiles: 5, maximum: 20, layout: 'petals' };
  assert.equal(saveBondProfile({ settings: petals, best }, storage), true);
  assert.deepEqual(readBondProfile(storage), { settings: petals, best, warning: '' });
  const rows = { ...petals, layout: 'rows' };
  assert.equal(saveBondProfile({ settings: rows, best }, storage), true);
  assert.deepEqual(readBondProfile(storage).settings, rows, 'a chosen Rows layout is kept');
  assert.equal(bondCategory(petals), bondCategory({ ...petals, layout: 'rows' }));
  const round = { values: [9, 1, 13, 3, 2], selected: [1, 3, 4], solved: true, retried: false };
  assert.deepEqual(recordBond(best, petals, round, 900), { ...best, '5:20': 900 });
});

test('records are first-try only, settings-specific, persistent, and isolated from other games', () => {
  const settings = { tiles: 5, maximum: 20, layout: 'rows' };
  const round = { values: [9, 1, 13, 3, 2], selected: [1, 3, 4], solved: true, retried: false };
  let best = recordBond({}, settings, round, 1000);
  assert.equal(best[bondCategory(settings)], 1000);
  assert.equal(recordBond(best, settings, { ...round, retried: true }, 100), best);
  assert.equal(recordBond(best, settings, { ...round, solved: false }, 100), best);
  assert.equal(recordBond(best, settings, round, 2000), best);
  best = recordBond(best, { tiles: 6, maximum: 20 }, round, 1200);
  best = recordBond(best, { tiles: 5, maximum: 30 }, round, 1300);
  assert.deepEqual(best, { '5:20': 1000, '6:20': 1200, '5:30': 1300 });
  const data = new Map([
    ['trainyobrain.make-10.v1', 'untouched'],
    ['trainyobrain.ten-frame.v1', 'untouched'],
  ]);
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  assert.equal(saveBondProfile({ settings, best }, storage), true);
  assert.deepEqual(readBondProfile(storage), { settings, best, warning: '' });
  assert.equal(data.get('trainyobrain.make-10.v1'), 'untouched');
  assert.equal(data.get('trainyobrain.ten-frame.v1'), 'untouched');
  for (const raw of [
    '{',
    '{"settings":{},"best":{}}',
    JSON.stringify({ settings, best: { '5:20': -1 } }),
    JSON.stringify({ settings, best: { '5:20': '100' } }),
  ]) {
    assert.match(readBondProfile({ getItem: () => raw }).warning, /could not be loaded/);
  }
  assert.match(
    readBondProfile({
      getItem: () => {
        throw new Error('denied');
      },
    }).warning,
    /could not be loaded/,
  );
  assert.equal(
    saveBondProfile(
      { settings, best },
      {
        setItem: () => {
          throw new Error('denied');
        },
      },
    ),
    false,
  );
});

test('Number Bonds updates merge the latest bests and leave unreadable saves untouched', () => {
  const key = 'trainyobrain.number-bonds.v1';
  const settings = { tiles: 5, maximum: 10, layout: 'rows' };
  const disk = new Map([[key, JSON.stringify({ settings, best: { '5:10': 1800, '6:20': 2500 } })]]);
  const storage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  const petals = { ...settings, layout: 'petals' };
  const result = updateBondProfile(petals, (latest) => ({ ...latest, '5:10': 1500 }), storage);
  assert.equal(result.status, 'saved');
  assert.deepEqual(result.previous, { '5:10': 1800, '6:20': 2500 });
  assert.deepEqual(JSON.parse(disk.get(key)), { settings: petals, best: { '5:10': 1500, '6:20': 2500 } });

  // A future build's record must survive a rollback.
  for (const unreadable of ['{', '{"settings":{"tiles":5,"maximum":10},"best":{"5:10":1800,"10:200":2500}}']) {
    disk.set(key, unreadable);
    const skipped = updateBondProfile(settings, () => ({ '5:10': 4000 }), storage);
    assert.deepEqual(skipped, { status: 'unreadable', warning: 'Saved progress could not be loaded.' });
    assert.equal(disk.get(key), unreadable);
  }
});