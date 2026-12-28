import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkFrameAnswer,
  choices,
  frameAnswer,
  generateFrame,
  readFrameProfile,
  recordFrameAnswer,
  saveFrameProfile,
  updateFrameProfile,
} from '../src/ten-frame.ts';

for (const size of [5, 10]) {
  for (const mode of ['count', 'missing']) {
    test(`${size}-frame ${mode} fills rows in order and always has a nonzero available answer`, () => {
      const minimum = mode === 'missing' ? 0 : 1;
      const seen = new Set();
      for (let index = 0; index < size; index++) {
        const frame = generateFrame(mode, size, undefined, () => (index + 0.5) / size);
        assert.equal(frame.count, minimum + index);
        assert.deepEqual(
          frame.cells,
          Array.from({ length: size }, (_, cell) => cell < frame.count),
        );
        const answer = frameAnswer(frame);
        seen.add(answer);
        assert(choices.slice(0, size).includes(answer));
        assert.equal(checkFrameAnswer(frame, answer, 100, true, 500).correct, true);
        assert.equal(checkFrameAnswer(frame, 0, 100, true, 500).correct, false);
        for (let nextIndex = 0; nextIndex < size - 1; nextIndex++) {
          const next = generateFrame(mode, size, frame.count, () => (nextIndex + 0.5) / (size - 1));
          assert.notEqual(next.count, frame.count);
          assert(choices.slice(0, size).includes(frameAnswer(next)));
          assert(next.count >= minimum && next.count < minimum + size);
        }
      }
      assert.equal(seen.size, size);
    });
  }
}

test('checking answers measures solve time and rewards fast first tries without penalizing retries', () => {
  const frame = generateFrame('missing', 10, undefined, () => 0.75);
  assert.equal(frame.count, 7);
  assert.deepEqual(checkFrameAnswer(frame, 7, 100, true, 600), { correct: false });
  assert.deepEqual(checkFrameAnswer(frame, 3, 100, true, 3099), {
    correct: true,
    elapsed: 2999,
    missing: 3,
    firstTry: true,
    quick: true,
  });
  assert.equal(checkFrameAnswer(frame, 3, 100, true, 3100).quick, false);
  assert.deepEqual(checkFrameAnswer(frame, 3, 100, false, 1100), {
    correct: true,
    elapsed: 1000,
    missing: 3,
    firstTry: false,
    quick: false,
  });
});

test('only faster first-try records persist, separately by frame size and goal', () => {
  let best = {};
  for (const size of [5, 10]) {
    for (const mode of ['count', 'missing']) {
      const frame = generateFrame(mode, size, undefined, () => 0.5);
      const answer = frameAnswer(frame);
      best = recordFrameAnswer(best, frame, checkFrameAnswer(frame, answer, 100, true, 4100));
      assert.equal(recordFrameAnswer(best, frame, checkFrameAnswer(frame, 0, 100, true, 200)), best);
      assert.equal(recordFrameAnswer(best, frame, checkFrameAnswer(frame, answer, 100, false, 200)), best);
      assert.equal(recordFrameAnswer(best, frame, checkFrameAnswer(frame, answer, 100, true, 4600)), best);
      best = recordFrameAnswer(best, frame, checkFrameAnswer(frame, answer, 100, true, 1900));
    }
  }
  assert.deepEqual(best, { '5:count': 1800, '5:missing': 1800, '10:count': 1800, '10:missing': 1800 });
  const data = new Map([['trainyobrain.make-10.v1', 'keep existing game data']]);
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  assert.equal(saveFrameProfile({ mode: 'missing', size: 5, best }, storage), true);
  assert.deepEqual(readFrameProfile(storage), { mode: 'missing', size: 5, best, warning: '' });
  assert.equal(data.get('trainyobrain.make-10.v1'), 'keep existing game data');
  assert.match(readFrameProfile({ getItem: () => '{' }).warning, /could not be loaded/);
});

test('old scattered preferences migrate to classic ten frames without losing ordered records', () => {
  const profile = readFrameProfile({
    getItem: () => JSON.stringify({ layout: 'scattered', best: { rows: 1500, scattered: 1800 } }),
  });
  assert.deepEqual(profile, {
    mode: 'count',
    size: 10,
    best: { rows: 1500, scattered: 1800, '10:count': 1500 },
    warning: '',
  });
});

test('Ten Frame updates merge the latest bests and leave unreadable saves untouched', () => {
  const key = 'trainyobrain.ten-frame.v1';
  const disk = new Map([[key, JSON.stringify({ mode: 'count', size: 10, best: { '10:count': 1500, '5:missing': 2100 } })]]);
  const storage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  const result = updateFrameProfile({ size: 5 }, (latest) => ({ ...latest, '5:count': 1900 }), storage);
  assert.equal(result.status, 'saved');
  assert.deepEqual(result.previous, { '10:count': 1500, '5:missing': 2100 });
  assert.deepEqual(JSON.parse(disk.get(key)), {
    mode: 'count',
    size: 5,
    best: { '10:count': 1500, '5:missing': 2100, '5:count': 1900 },
  });

  // A future build's mode must survive a rollback.
  for (const unreadable of ['{', '{"mode":"subitize","size":10,"best":{"10:count":1500}}']) {
    disk.set(key, unreadable);
    const skipped = updateFrameProfile({ mode: 'missing' }, () => ({ '10:count': 4000 }), storage);
    assert.deepEqual(skipped, { status: 'unreadable', warning: 'Saved progress could not be loaded.' });
    assert.equal(disk.get(key), unreadable);
  }
});