import assert from 'node:assert/strict';
import test from 'node:test';
import { gameIds } from '../src/arcade-stats.ts';
import { historyWarning, mixedRow, mostPlayed, playSession, readMostPlayedFlight, saveMostPlayedFlight } from '../src/most-played.ts';
import { addPlayer, choosePlayer, loadPlayers, mostPlayedFlightKey, playerStorage, playHistoryKey, removePlayer, resetPlayerSession } from '../src/players.ts';

const order = ['quicksum', 'grid', 'frame', 'bonds', 'wordmix'];
const locks = { request: (_, __, run) => Promise.resolve().then(run) };
const day = 24 * 60 * 60 * 1000;

function fresh(entries = {}) {
  const data = new Map(Object.entries(entries));
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  resetPlayerSession();
  loadPlayers(storage);
  return storage;
}

test('the latest qualifying play leads grade suggestions without duplicates or cross-player history', async () => {
  const disk = fresh();
  const catalog = gameIds.filter((id) => id !== 'multiply');
  const now = Date.now();
  const ada = addPlayer('Ada', false, disk, undefined, 'Pre-K').player;
  const storage = playerStorage(disk);
  const row = (grade, target = playerStorage(disk)) => mixedRow(grade, catalog, target, now);
  for (const [grade, suggested] of [
    ['Pre-K', ['missing', 'firstletter', 'frame', 'bonds']],
    ['Kindergarten', ['firstletter', 'missing', 'frame', 'bonds']],
    ['First Grade', ['bonds', 'quicksum', 'wordmix', 'grid']],
    ['Second Grade', ['quicksum', 'grid', 'wordmix', 'bonds']],
  ]) assert.deepEqual(row(grade), { last: undefined, suggested, warning: '' });
  storage.setItem(playHistoryKey, JSON.stringify([
    { game: 'obsolete', date: now },
    { game: 'missing', date: now - 45 * day },
  ]));
  assert.equal(await playSession('multiply', storage, locks)(now), '');
  assert.deepEqual(row('Pre-K'), { last: 'missing', suggested: ['firstletter', 'frame', 'bonds'], warning: '' });
  assert.deepEqual(row('Second Grade'), { last: 'missing', suggested: ['quicksum', 'grid', 'wordmix', 'bonds'], warning: '' });
  assert.equal(await playSession('firstletter', storage, locks)(now - 1), '');
  assert.deepEqual(row('Pre-K'), { last: 'firstletter', suggested: ['missing', 'frame', 'bonds'], warning: '' });
  assert.equal(await playSession('frame', storage, locks)(now), '');
  assert.deepEqual(row('Pre-K'), { last: 'frame', suggested: ['missing', 'firstletter', 'bonds'], warning: '' });
  assert.ok(JSON.parse(storage.getItem(playHistoryKey)).some(({ game }) => game === 'obsolete'));
  addPlayer('Bo', false, disk, undefined, 'Pre-K');
  assert.equal(row('Pre-K').last, undefined);
  choosePlayer(ada.id, disk);
  assert.equal(row('Pre-K').last, 'frame');
});

test('ranks by count, then recency and catalog order, ignoring expired and future sessions', () => {
  const now = Date.now();
  const sessions = [
    { game: 'grid', date: now - 2 },
    { game: 'grid', date: now - 1 },
    { game: 'frame', date: now },
    { game: 'bonds', date: now - 1 },
    { game: 'wordmix', date: now - 1 },
    { game: 'bonds', date: now - 28 * day },
    { game: 'wordmix', date: now + 1 },
  ];
  const disk = fresh({ [playHistoryKey]: JSON.stringify(sessions) });
  const storage = playerStorage(disk);
  assert.deepEqual(mostPlayed(order, storage, now), {
    personalized: true, games: ['grid', 'frame', 'bonds', 'wordmix', 'quicksum'],
  });
  assert.deepEqual(mostPlayed(order, storage, now + 29 * day), { personalized: false, games: order });
});

test('defaults on and does not write or replace saved choices', () => {
  for (const [saved, enabled] of [[null, true], ['on', true], ['off', false]]) {
    const disk = fresh(saved === null ? {} : { [mostPlayedFlightKey]: saved });
    assert.equal(readMostPlayedFlight(playerStorage(disk)), enabled);
    assert.equal(disk.getItem(mostPlayedFlightKey), saved);
  }
});

test('records once per session and isolates history and settings across profiles', async () => {
  const disk = fresh({ 'trainyobrain.arcade-stats.v1': 'existing' });
  const guest = playerStorage(disk);
  saveMostPlayedFlight(false, guest);
  assert.equal(readMostPlayedFlight(guest), false);
  assert.equal(await playSession('quicksum', guest, locks)(), '');
  const ada = addPlayer('Ada', true, disk).player;
  assert.equal(ada.existing, true);
  const storage = playerStorage(disk);
  assert.equal(readMostPlayedFlight(storage), true);
  assert.equal(storage.getItem(mostPlayedFlightKey), null);
  assert.equal(storage.getItem(playHistoryKey), null);
  saveMostPlayedFlight(true, storage);
  const first = playSession('frame', storage, locks);
  assert.deepEqual(await Promise.all([first(), first(), first()]), ['', '', '']);
  assert.equal(JSON.parse(storage.getItem(playHistoryKey)).length, 1);
  assert.equal(mostPlayed(order, storage).personalized, false);

  const bo = addPlayer('Bo', false, disk).player;
  assert.equal(readMostPlayedFlight(playerStorage(disk)), true);
  assert.equal(playerStorage(disk).getItem(mostPlayedFlightKey), null);
  assert.equal(playerStorage(disk).getItem(playHistoryKey), null);
  assert.equal(await playSession('frame', storage, locks)(), '');
  resetPlayerSession();
  choosePlayer(ada.id, disk);
  assert.equal(readMostPlayedFlight(playerStorage(disk)), true);
  assert.equal(playerStorage(disk).getItem(playHistoryKey) && JSON.parse(storage.getItem(playHistoryKey)).length, 2);

  const inFlight = playSession('frame', storage, locks);
  removePlayer(ada.id, disk);
  assert.equal(await inFlight(), historyWarning);
  assert.equal(storage.getItem(playHistoryKey), null);
  assert.equal(storage.getItem(mostPlayedFlightKey), null);
  assert.equal(readMostPlayedFlight(guest), false);
  assert.equal(JSON.parse(guest.getItem(playHistoryKey)).length, 1);
  assert.equal(choosePlayer(bo.id, disk).ok, true);
});

test('unreadable history is not replaced by a successful session', async () => {
  const disk = fresh({ [playHistoryKey]: '{' });
  const storage = playerStorage(disk);
  assert.throws(() => mostPlayed(order, storage));
  assert.equal(await playSession('frame', storage, locks)(), historyWarning);
  assert.equal(storage.getItem(playHistoryKey), '{');
});

test('ranks new games without writing unknown game IDs to older builds', async () => {
  const now = Date.now();
  const older = JSON.stringify([{ game: 'quicksum', date: now }]);
  const storage = playerStorage(fresh({ [playHistoryKey]: older }));
  assert.equal(await playSession('firstletter', storage, locks)(now), '');
  assert.equal(await playSession('firstletter', storage, locks)(now), '');
  assert.equal(await playSession('multiply', storage, locks)(now), '');
  assert.equal(storage.getItem(playHistoryKey), older);
  assert.deepEqual(mostPlayed([...order, 'firstletter', 'multiply'], storage, now), {
    personalized: true, games: ['firstletter', order[0], 'multiply', ...order.slice(1)],
  });
});
