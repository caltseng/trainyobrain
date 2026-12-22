import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkFrameAnswer,
  generateFrame,
  readFrameProfile,
  recordFrameAnswer,
  saveFrameProfile,
} from '../src/ten-frame.ts';

test('all eleven counts fit a ten frame, including empty and full frames', () => {
  for (let count = 0; count <= 10; count++) {
    const ordered = generateFrame('rows', undefined, () => (count + 0.5) / 11);
    assert.equal(ordered.count, count);
    assert.deepEqual(
      ordered.cells,
      Array.from({ length: 10 }, (_, index) => index < count),
    );

    // An identity shuffle must still produce a visibly different scattered pattern.
    let first = true;
    const scattered = generateFrame('scattered', undefined, () => {
      if (!first) return 0.9999;
      first = false;
      return (count + 0.5) / 11;
    });
    assert.equal(scattered.cells.length, 10);
    assert.equal(scattered.cells.filter(Boolean).length, count);
    if (count > 0 && count < 10) assert.notDeepEqual(scattered.cells, ordered.cells);
    else assert.deepEqual(scattered, ordered);
  }
});

test('mixed practice produces both layouts and the next frame never repeats the same count', () => {
  const values = [0.5, 0.2];
  const row = generateFrame('mixed', undefined, () => values.shift());
  assert.equal(row.count, 5);
  assert.equal(row.pattern, 'rows');
  const next = generateFrame('mixed', row.count, () => 0.5);
  assert.equal(next.count, 6);
  assert.equal(next.pattern, 'scattered');
});

test('checking answers gives the missing dots and rewards fast first tries without penalizing retries', () => {
  const frame = generateFrame('rows', undefined, () => 0.65);
  assert.deepEqual(checkFrameAnswer(frame, 6, 100, true, 600), { correct: false });
  assert.deepEqual(checkFrameAnswer(frame, 7, 100, true, 3099), {
    correct: true,
    elapsed: 2999,
    missing: 3,
    firstTry: true,
    quick: true,
  });
  assert.equal(checkFrameAnswer(frame, 7, 100, true, 3100).quick, false);
  assert.deepEqual(checkFrameAnswer(frame, 7, 100, false, 1100), {
    correct: true,
    elapsed: 1000,
    missing: 3,
    firstTry: false,
    quick: false,
  });
});

test('only faster first-try times become records, separately for both layouts', () => {
  const rows = generateFrame('rows', undefined, () => 0.5);
  const scattered = generateFrame('scattered', undefined, () => 0.5);
  const best = recordFrameAnswer({}, rows, checkFrameAnswer(rows, 5, 100, true, 4100));
  assert.deepEqual(best, { rows: 4000 });
  assert.equal(recordFrameAnswer(best, rows, checkFrameAnswer(rows, 4, 100, true, 200)), best);
  assert.equal(recordFrameAnswer(best, rows, checkFrameAnswer(rows, 5, 100, false, 200)), best);
  assert.equal(recordFrameAnswer(best, rows, checkFrameAnswer(rows, 5, 100, true, 4600)).rows, 4000);
  const faster = recordFrameAnswer(best, rows, checkFrameAnswer(rows, 5, 100, true, 1900));
  const both = recordFrameAnswer(faster, scattered, checkFrameAnswer(scattered, 5, 100, true, 2600));
  assert.deepEqual(both, { rows: 1800, scattered: 2500 });

  const data = new Map([['trainyobrain.make-10.v1', 'keep existing game data']]);
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  assert.equal(saveFrameProfile({ layout: 'scattered', best: both }, storage), true);
  assert.deepEqual(readFrameProfile(storage), { layout: 'scattered', best: both, warning: '' });
  assert.equal(data.get('trainyobrain.make-10.v1'), 'keep existing game data');
  assert.match(readFrameProfile({ getItem: () => '{' }).warning, /could not be loaded/);
});
