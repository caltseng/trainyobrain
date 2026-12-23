import assert from 'node:assert/strict';
import test from 'node:test';

test('ordinary runs cycle through all six celebrations and pick up after reload', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const stored = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  const { nextArcadeCelebration: firstPage } = await import('../src/arcade.ts');
  assert.deepEqual(Array.from({ length: 3 }, firstPage), ['lift', 'flip', 'smash']);
  const { nextArcadeCelebration: nextPage } = await import('../src/arcade.ts?next-page');
  assert.deepEqual(Array.from({ length: 4 }, nextPage), ['blast', 'dance', 'finish', 'lift']);
});

test('failed storage writes do not repeat the last celebration in memory', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: () => 'flip',
      setItem: () => { throw new Error('Storage quota reached'); },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  const warn = t.mock.method(console, 'warn', () => {});
  const { nextArcadeCelebration } = await import('../src/arcade.ts?blocked-storage');
  assert.equal(nextArcadeCelebration(), 'smash');
  assert.equal(nextArcadeCelebration(), 'blast');
  assert.equal(warn.mock.callCount(), 2);
});
