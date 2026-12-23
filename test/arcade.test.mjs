import assert from 'node:assert/strict';
import test from 'node:test';
import { nextArcadeCelebration as firstPage } from '../src/arcade.ts';

test('a restored page alternates with the last arcade run in the tab', async (t) => {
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
  const { nextArcadeCelebration: nextPage } = await import('../src/arcade.ts?next-page');

  assert.equal(firstPage(), 'lift');
  assert.equal(nextPage(), 'flip');
  assert.equal(firstPage(), 'lift');
});
