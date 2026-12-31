import assert from 'node:assert/strict';
import test from 'node:test';
import { resetArcadeHistory, updateArcadeStars } from '../src/arcade-stats.ts';
import { defaultArcadeRounds } from '../src/arcade.ts';
import { arrayProfileKey } from '../src/array-multiply.ts';
import { playerSettings } from '../src/player-settings.ts';
import { bondSettingsError, readBondProfile, saveBondProfile } from '../src/number-bonds.ts';
import { defaultWordMixMaximum } from '../src/wordmix.ts';
import { cannotLoad, cannotSave } from '../src/storage-warnings.ts';
import {
  addPlayer,
  arcadeArchiveKey,
  changePlayerLook,
  choosePlayer,
  cleanName,
  currentPlayer,
  editPlayer,
  gameSettingsKey,
  hasEarlierData,
  loadPlayers,
  picturePickChoicesArchiveKey,
  picturePickChoicesStarsKey,
  playHistoryKey,
  playersKey,
  playerStorage,
  practiceWriteStorage,
  readRoster,
  removePlayer,
  renamePlayer,
  resetPlayerSession,
  statsWriteStorage,
  withPlayerRosterWrite,
} from '../src/players.ts';

const statsKey = 'trainyobrain.arcade-stats.v1';
const gridKey = 'trainyobrain.make-10.v1';

function memory(entries = {}) {
  const stored = new Map(Object.entries(entries));
  return {
    stored,
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key),
  };
}

function fresh(entries) {
  resetPlayerSession();
  const disk = memory(entries);
  loadPlayers(disk);
  return disk;
}

test('grade defaults use supported settings while per-player edits win after reload and switching', () => {
  const disk = fresh();
  const expected = [
    ['Pre-K', 5, 3, defaultWordMixMaximum, 'easy'],
    ['Kindergarten', 10, 3, defaultWordMixMaximum, 'easy'],
    ['First Grade', 10, 3, 5, 'easy'],
    ['Second Grade', 20, 4, 6, 'hard'],
  ];
  const players = expected.map(([grade, maximum, addends, letters, level]) => {
    const result = addPlayer(grade, false, disk, undefined, grade);
    assert.equal(result.ok, true);
    const { game } = playerSettings(disk).read();
    assert.deepEqual(game('quicksum').value, { addends, maximum: 9 });
    assert.equal(game('wordmix').value, letters);
    assert.equal(game('grid').value.level, level);
    assert.equal(game('frame').value.size, 10);
    assert.equal(game('bonds').value.maximum, maximum);
    assert.equal(bondSettingsError(game('bonds').value), '');
    assert.equal(playerStorage(disk).getItem(gameSettingsKey), null, 'reading defaults does not write settings');
    return result.player;
  });
  const store = playerSettings(disk);
  assert.equal(store.saveGame('grid', (value) => ({ ...value, level: 'easy' })), '');
  assert.equal(store.saveGame('quicksum', () => ({ addends: 5, maximum: 12 })), '');
  assert.equal(choosePlayer(players[0].id, disk).ok, true);
  assert.equal(playerSettings(disk).read().game('bonds').value.maximum, 5);
  resetPlayerSession();
  loadPlayers(disk);
  assert.equal(currentPlayer().grade, 'Pre-K');
  assert.equal(choosePlayer(players[3].id, disk).ok, true);
  assert.equal(currentPlayer().grade, 'Second Grade');
  assert.deepEqual(playerSettings(disk).read().game('quicksum').value, { addends: 5, maximum: 12 });
  assert.equal(playerSettings(disk).read().game('grid').value.level, 'easy');
});

test('Adult starts with challenging puzzles without changing timers, rounds or fixed games', () => {
  const disk = fresh();
  assert.equal(addPlayer('Ada', false, disk, undefined, 'Adult').ok, true);
  resetPlayerSession();
  loadPlayers(disk);
  assert.equal(currentPlayer().grade, 'Adult');
  const { game, rounds } = playerSettings(disk).read();
  assert.deepEqual(game('grid').value, { level: 'hard', mode: 'leftovers', timed: false });
  assert.deepEqual(game('frame').value, { size: 10, mode: 'missing' });
  const bonds = game('bonds').value;
  assert.deepEqual(bonds, { tiles: 8, maximum: 50, layout: 'petals' });
  assert.equal(bondSettingsError(bonds), '');
  assert.deepEqual(game('quicksum').value, { addends: 8, maximum: 100 });
  assert.equal(game('wordmix').value, 7);
  assert.deepEqual(game('multiply').value, { maximum: 12, choiceCount: 6 });
  assert.equal(game('missing').value, null);
  assert.equal(game('firstletter').value, null);
  assert.equal(rounds('grid'), defaultArcadeRounds('grid'));
  assert.equal(playerStorage(disk).getItem(gameSettingsKey), null);
});

test('editing a profile grade reseeds untouched games but preserves manual settings', () => {
  const disk = fresh();
  const { player } = addPlayer('Ada', false, disk, undefined, 'First Grade');
  assert.equal(playerSettings(disk).saveGame('multiply', () => ({ maximum: 9, choiceCount: 8 })), '');
  assert.equal(editPlayer(player.id, { name: 'Ada', grade: 'Adult' }, disk).ok, true);
  assert.equal(playerSettings(disk).read().game('grid').value.level, 'hard');
  resetPlayerSession();
  loadPlayers(disk);
  assert.equal(currentPlayer().grade, 'Adult');
  assert.deepEqual(playerSettings(disk).read().game('multiply').value, { maximum: 9, choiceCount: 8 });
  assert.equal(editPlayer(player.id, { name: 'Ada', grade: undefined }, disk).ok, true);
  resetPlayerSession();
  loadPlayers(disk);
  assert.equal(currentPlayer().grade, undefined);
  assert.equal(playerSettings(disk).read().game('grid').value.level, 'easy');
  assert.deepEqual(playerSettings(disk).read().game('multiply').value, { maximum: 9, choiceCount: 8 });
});

test('claiming earlier data as Adult preserves legacy settings without freezing record-only defaults', () => {
  const disk = fresh({ [arrayProfileKey]: '9' });
  const guest = playerStorage(disk);
  assert.equal(saveBondProfile({ settings: { tiles: 5, maximum: 10, layout: 'petals' }, best: { '5:10': 125 } }, guest), true);
  assert.equal(addPlayer('Ada', true, disk, undefined, 'Adult').ok, true);
  const { game } = playerSettings(disk).read();
  assert.equal(game('multiply').value.maximum, 9);
  assert.equal(game('bonds').value.maximum, 50);
});

test('claiming Guest GridSum data preserves custom levels and leaves untouched levels grade-based', () => {
  for (const [grade, legacy, expectedLevel] of [
    ['First Grade', { level: 'hard', mode: 'perfect', timed: true }, 'hard'],
    ['Second Grade', { level: 'medium', mode: 'perfect', timed: true }, 'medium'],
    ['Second Grade', { level: 'easy', mode: 'leftovers', timed: false }, 'hard'],
    ['Adult', { level: 'medium', mode: 'perfect', timed: true }, 'medium'],
  ]) {
    const disk = fresh({
      [gridKey]: JSON.stringify({ preferences: legacy, records: { boards: 1, groups: 3, best: {} } }),
    });
    assert.equal(addPlayer('Ada', true, disk, undefined, grade).ok, true);
    const expected = { ...legacy, level: expectedLevel };
    assert.deepEqual(playerSettings(disk).read().game('grid').value, expected);
    resetPlayerSession();
    loadPlayers(disk);
    assert.deepEqual(playerSettings(disk).read().game('grid').value, expected);

    const newer = { level: 'advanced', mode: 'leftovers', timed: false };
    assert.equal(playerSettings(disk).saveGame('grid', () => newer), '');
    resetPlayerSession();
    loadPlayers(disk);
    assert.deepEqual(playerSettings(disk).read().game('grid').value, newer);
  }
});

test('an ambiguous older Number Bonds save can use the Adult challenge without losing best times', () => {
  const disk = fresh();
  const best = { '5:20': 125 };
  const legacy = { tiles: 5, maximum: 20, layout: 'rows' };
  assert.equal(saveBondProfile({ settings: legacy, best }, playerStorage(disk)), true);
  assert.equal(addPlayer('Ada', true, disk, undefined, 'Adult').ok, true);
  const store = playerSettings(disk);
  assert.deepEqual(store.read().game('bonds').value, legacy);
  assert.equal(store.saveGame('bonds', (latest) => ({ ...latest, tiles: 8, maximum: 50 })), '');
  assert.deepEqual(store.read().game('bonds').value, { ...legacy, tiles: 8, maximum: 50 });
  assert.deepEqual(readBondProfile(playerStorage(disk)).best, best);
});

test('Pre-K starts with four Number Bonds tiles even when legacy settings differ', () => {
  const disk = fresh();
  addPlayer('Ada', false, disk, undefined, 'Pre-K');
  const legacy = { tiles: 3, maximum: 10, layout: 'petals' };
  assert.equal(saveBondProfile({ settings: legacy, best: {} }, playerStorage(disk)), true);
  const settings = playerSettings(disk);
  assert.deepEqual(settings.read().game('bonds').value, { ...legacy, tiles: 4, maximum: 5 });
  assert.equal(settings.saveGame('bonds', () => legacy), '');
  assert.deepEqual(settings.read().game('bonds').value, legacy);
});

test('game settings follow the player through guest adoption, switches and reloads', () => {
  const disk = fresh();
  const guest = playerSettings(disk);
  guest.saveMode('regular');
  guest.saveRounds('quicksum', 4);
  guest.saveGame('quicksum', () => ({ addends: 2, maximum: 12 }));
  guest.saveGame('wordmix', () => 7);
  assert.equal(hasEarlierData(disk), true);
  const ada = addPlayer('Ada', true, disk).player;
  assert.equal(guest.saveRounds('quicksum', 1), cannotSave, 'a guest editor cannot write after adoption');
  const bo = addPlayer('Bo', false, disk).player;
  const boSettings = playerSettings(disk);
  assert.equal(boSettings.read().mode, 'arcade');
  assert.equal(boSettings.read().rounds('quicksum'), 10);
  assert.deepEqual(boSettings.read().game('quicksum').value, { addends: 3, maximum: 9 });
  assert.equal(boSettings.read().game('wordmix').value, 5);
  boSettings.saveRounds('quicksum', 6);
  boSettings.saveGame('quicksum', () => ({ addends: 5, maximum: 20 }));
  boSettings.saveGame('wordmix', () => 3);

  choosePlayer(ada.id, disk);
  assert.equal(boSettings.saveMode('regular'), cannotSave);
  const tab = memory();
  resetPlayerSession(tab);
  loadPlayers(disk);
  const savedAda = playerSettings(disk).read();
  assert.equal(savedAda.mode, 'regular');
  assert.equal(savedAda.rounds('quicksum'), 4);
  assert.deepEqual(savedAda.game('quicksum').value, { addends: 2, maximum: 12 });
  assert.equal(savedAda.game('wordmix').value, 7);

  choosePlayer(bo.id, disk);
  resetPlayerSession(tab);
  loadPlayers(disk);
  const savedBo = playerSettings(disk).read();
  assert.equal(savedBo.mode, 'arcade');
  assert.equal(savedBo.rounds('quicksum'), 6);
  assert.deepEqual(savedBo.game('quicksum').value, { addends: 5, maximum: 20 });
  assert.equal(savedBo.game('wordmix').value, 3);
});

test('Array Multiply keeps the saved numeric maximum and scopes choice counts to each player', () => {
  const disk = fresh({ [gameSettingsKey]: JSON.stringify({ rounds: {}, games: { multiply: 12 } }) });
  const guest = playerSettings(disk);
  assert.deepEqual(guest.read().game('multiply').value, { maximum: 12, choiceCount: 6 });
  assert.equal(guest.saveGame('multiply', (latest) => ({ ...latest, choiceCount: 5 })), '');
  assert.deepEqual(JSON.parse(disk.getItem(gameSettingsKey)).games, { multiply: 12, multiplyChoices: 5, multiplyChoiceCount: 5 });
  assert.equal(guest.saveGame('multiply', (latest) => ({ ...latest, choiceCount: 7 })), cannotSave);
  const ada = addPlayer('Ada', true, disk).player;
  addPlayer('Bo', false, disk);
  assert.deepEqual(playerSettings(disk).read().game('multiply').value, { maximum: 5, choiceCount: 6 });
  const bo = playerSettings(disk);
  assert.equal(bo.saveGame('multiply', () => ({ maximum: 9, choiceCount: 8 })), '');
  choosePlayer(ada.id, disk);
  assert.deepEqual(playerSettings(disk).read().game('multiply').value, { maximum: 12, choiceCount: 5 });
});

test('Picture Pick preserves legacy settings, stays rollback-readable, and saves difficulty per player', () => {
  const disk = fresh({ [gameSettingsKey]: JSON.stringify({ rounds: {}, games: { picturepick: null, wordmix: 6 } }) });
  const guest = playerSettings(disk);
  assert.equal(guest.read().game('picturepick').value, 4);
  assert.equal(guest.saveGame('picturepick', () => 2), '');
  const saved = JSON.parse(disk.getItem(gameSettingsKey));
  assert.deepEqual(saved.games, { picturepick: null, picturePickChoices: 2, wordmix: 6 });
  assert.equal(guest.saveGame('picturepick', () => 5), cannotSave);
  assert.equal(guest.read().game('wordmix').value, 6);
  const ada = addPlayer('Ada', true, disk).player;
  addPlayer('Bo', false, disk);
  assert.equal(playerSettings(disk).read().game('picturepick').value, 4);
  assert.equal(playerSettings(disk).saveGame('picturepick', () => 3), '');
  choosePlayer(ada.id, disk);
  assert.equal(playerSettings(disk).read().game('picturepick').value, 2);
});

test('Array Multiply plays saved 4-choice settings with 5 and keeps 8 choices readable by older builds', () => {
  const disk = fresh({ [gameSettingsKey]: JSON.stringify({ rounds: {}, games: { multiply: 9, multiplyChoices: 4 } }) });
  const guest = playerSettings(disk);
  assert.deepEqual(guest.read().game('multiply').value, { maximum: 9, choiceCount: 5 });
  assert.deepEqual(JSON.parse(disk.getItem(gameSettingsKey)).games, { multiply: 9, multiplyChoices: 4 }, 'reading does not rewrite');
  assert.equal(guest.saveGame('multiply', (latest) => ({ ...latest, choiceCount: 4 })), cannotSave);
  assert.equal(guest.saveGame('multiply', (latest) => ({ ...latest, choiceCount: 8 })), '');
  assert.deepEqual(JSON.parse(disk.getItem(gameSettingsKey)).games, { multiply: 9, multiplyChoices: 6, multiplyChoiceCount: 8 });
  assert.deepEqual(guest.read().game('multiply').value, { maximum: 9, choiceCount: 8 });
  // An older build that only knows multiplyChoices changes it to 5.
  const saved = JSON.parse(disk.getItem(gameSettingsKey));
  disk.setItem(gameSettingsKey, JSON.stringify({ ...saved, games: { ...saved.games, multiplyChoices: 5 } }));
  assert.deepEqual(guest.read().game('multiply').value, { maximum: 9, choiceCount: 5 });
});

test('game settings read legacy preferences without rewriting records or sound', () => {
  const legacy = {
    [gridKey]: JSON.stringify({
      preferences: { level: 'hard', mode: 'perfect', timed: true, sound: false, soundChosen: true },
      records: { boards: 2, groups: 3, best: { 'hard:perfect:board': 300 } },
    }),
    'trainyobrain.ten-frame.v1': JSON.stringify({ size: 5, mode: 'missing', best: { '5:missing': 400 } }),
    'trainyobrain.number-bonds.v1': JSON.stringify({ settings: { tiles: 4, maximum: 12 }, best: { '4:12': 500 } }),
    'trainyobrain.array-multiply.v1': '9',
  };
  const disk = fresh(legacy);
  const editor = playerSettings(disk);
  assert.deepEqual(editor.read().game('grid').value, { level: 'hard', mode: 'perfect', timed: true });
  assert.deepEqual(editor.read().game('frame').value, { size: 5, mode: 'missing' });
  assert.deepEqual(editor.read().game('bonds').value, { tiles: 4, maximum: 12, layout: 'rows' });
  assert.deepEqual(editor.read().game('multiply').value, { maximum: 9, choiceCount: 6 });
  assert.equal(disk.getItem(gameSettingsKey), null, 'loading a legacy profile is read-only');
  const secondEditor = playerSettings(disk);
  assert.equal(editor.saveGame('grid', (latest) => ({ ...latest, timed: false })), '');
  assert.equal(secondEditor.saveGame('grid', (latest) => ({ ...latest, level: 'easy' })), '');
  assert.deepEqual(editor.read().game('grid').value, { level: 'easy', mode: 'perfect', timed: false });
  assert.deepEqual(editor.read().game('frame').value, { size: 5, mode: 'missing' });
  for (const [key, value] of Object.entries(legacy)) assert.equal(disk.getItem(key), value);
  const infeasible = { tiles: 8, maximum: 3, layout: 'rows' };
  disk.setItem('trainyobrain.number-bonds.v1', JSON.stringify({ settings: infeasible, best: {} }));
  assert.deepEqual(editor.read().game('bonds').value, infeasible, 'legacy choices remain visible so the player can correct them');
});

test('game settings reject invalid changes and leave unreadable data untouched', () => {
  const disk = fresh();
  const store = playerSettings(disk);
  assert.equal(store.saveRounds('grid', 100), cannotSave);
  assert.equal(store.saveGame('bonds', () => ({ tiles: 8, maximum: 3, layout: 'rows' })), cannotSave);
  assert.equal(store.saveGame('quicksum', () => ({ addends: 1, maximum: 9 })), cannotSave);
  assert.equal(store.saveGame('wordmix', () => 8), cannotSave);
  assert.equal(disk.getItem(gameSettingsKey), null);
  for (const raw of ['{', '{"rounds":{"grid":0},"games":{}}']) {
    disk.setItem(gameSettingsKey, raw);
    assert.equal(store.read().warning, cannotLoad);
    assert.equal(store.saveMode('regular'), cannotSave);
    assert.equal(disk.getItem(gameSettingsKey), raw);
  }
});

test('without players, saved data keeps its original keys', () => {
  const disk = fresh({ [statsKey]: 'earlier' });
  assert.equal(currentPlayer(), null);
  assert.equal(playerStorage(disk).getItem(statsKey), 'earlier');
  playerStorage(disk).setItem(gridKey, 'grid');
  assert.equal(disk.getItem(gridKey), 'grid');
});

test('a first player can take the earlier times without moving them', () => {
  const disk = fresh({ [statsKey]: 'earlier' });
  assert.equal(hasEarlierData(disk), true);
  const ada = addPlayer('Ada', true, disk);
  assert.equal(ada.ok, true);
  assert.equal(ada.player.existing, true);
  assert.equal(playerStorage(disk).getItem(statsKey), 'earlier');
  playerStorage(disk).setItem(statsKey, 'ada');
  assert.equal(disk.getItem(statsKey), 'ada', 'the owner keeps writing the original key');

  const bo = addPlayer('Bo', true, disk);
  assert.equal(bo.player.existing, false, 'only the first player can take the earlier times');
  assert.equal(playerStorage(disk).getItem(statsKey), null);
  playerStorage(disk).setItem(statsKey, 'bo');
  assert.equal(disk.getItem(statsKey), 'ada');

  choosePlayer(ada.player.id, disk);
  assert.equal(playerStorage(disk).getItem(statsKey), 'ada');
  choosePlayer(bo.player.id, disk);
  assert.equal(playerStorage(disk).getItem(statsKey), 'bo');
});

test('a first player who starts fresh leaves the earlier times untouched', () => {
  const disk = fresh({ [statsKey]: 'earlier' });
  const ada = addPlayer('Ada', false, disk);
  assert.equal(ada.player.existing, false);
  assert.equal(playerStorage(disk).getItem(statsKey), null);
  playerStorage(disk).setItem(statsKey, 'ada');
  assert.equal(disk.getItem(statsKey), 'earlier');
});

test('an open guest session can save unless a first profile claims the earlier data', () => {
  for (const takeEarlier of [false, true]) {
    const disk = fresh({ [statsKey]: 'earlier' });
    const guest = playerStorage(disk);
    const { player } = addPlayer('Ada', takeEarlier, disk);
    assert.equal(player.existing, takeEarlier);
    for (const key of [statsKey, playHistoryKey]) {
      if (takeEarlier) {
        assert.throws(() => guest.setItem(key, 'guest replay'), /current player is no longer available/);
        assert.equal(disk.getItem(key), key === statsKey ? 'earlier' : null);
      } else {
        guest.setItem(key, 'guest replay');
        assert.equal(disk.getItem(key), 'guest replay');
        assert.equal(playerStorage(disk).getItem(key), null);
      }
    }
  }
});

test('chosen headbands persist without switching players or changing their data', () => {
  const tab = memory();
  resetPlayerSession(tab);
  const disk = memory({ [statsKey]: 'earlier history' });
  const ada = addPlayer('Ada', true, disk, 4).player;
  const bo = addPlayer('Bo', false, disk).player;
  assert.equal(ada.look, 4);
  assert.equal(bo.look, 0, 'a player without a choice still gets the first unused look');
  playerStorage(disk).setItem(gridKey, 'bo settings');
  choosePlayer(ada.id, disk);
  const roster = JSON.parse(disk.getItem(playersKey));
  disk.setItem(playersKey, JSON.stringify({ ...roster, current: bo.id }));
  const before = new Map(disk.stored);

  assert.equal(changePlayerLook(bo.id, 5, disk).ok, true);
  assert.deepEqual(currentPlayer(), ada);
  assert.equal(changePlayerLook(ada.id, 2, disk).ok, true);
  assert.deepEqual(currentPlayer(), { ...ada, look: 2 });
  assert.equal(changePlayerLook(ada.id, 6, disk).ok, false);
  assert.equal(addPlayer('Cy', false, disk, -1).ok, false);
  assert.deepEqual(readRoster(disk), {
    players: [{ ...ada, look: 2 }, { ...bo, look: 5 }],
    current: bo.id,
  });
  before.delete(playersKey);
  assert.deepEqual(new Map([...disk.stored].filter(([key]) => key !== playersKey)), before);

  resetPlayerSession(tab);
  loadPlayers(disk);
  assert.equal(currentPlayer().look, 2);
  choosePlayer(bo.id, disk);
  assert.equal(currentPlayer().look, 5);
  assert.equal(playerStorage(disk).getItem(gridKey), 'bo settings');
});

test('renaming keeps a player\'s data and two players may share a name', () => {
  const disk = fresh();
  const first = addPlayer('Sam', false, disk);
  playerStorage(disk).setItem(gridKey, 'first');
  const second = addPlayer('Sam', false, disk);
  playerStorage(disk).setItem(gridKey, 'second');
  const renamed = renamePlayer(first.player.id, '  Sammy  ', disk);
  assert.equal(renamed.player.name, 'Sammy');
  choosePlayer(first.player.id, disk);
  assert.equal(playerStorage(disk).getItem(gridKey), 'first');
  assert.equal(currentPlayer().name, 'Sammy');
  assert.notEqual(first.player.id, second.player.id);
});

test('removing a player erases only that player\'s data', (t) => {
  const disk = fresh({ [statsKey]: 'earlier', [gridKey]: 'earlier grid', [arcadeArchiveKey]: 'earlier archive' });
  const ada = addPlayer('Ada', true, disk);
  playerStorage(disk).setItem(playHistoryKey, 'ada history');
  playerStorage(disk).setItem(picturePickChoicesStarsKey, 'ada stars');
  const bo = addPlayer('Bo', false, disk);
  playerStorage(disk).setItem(statsKey, 'bo');
  playerStorage(disk).setItem(arcadeArchiveKey, 'bo archive');
  playerStorage(disk).setItem(picturePickChoicesArchiveKey, 'bo choices archive');
  playerStorage(disk).setItem(picturePickChoicesStarsKey, 'bo stars');
  playerStorage(disk).setItem(playHistoryKey, 'bo history');
  const removals = t.mock.method(disk, 'removeItem');
  const removed = removePlayer(bo.player.id, disk);
  assert.equal(removed.ok, true);
  assert.equal(removed.warning, '');
  const keys = removals.mock.calls.map(({ arguments: [key] }) => key);
  assert.deepEqual(keys, [...new Set(keys)], 'each key is removed once');
  assert(keys.every((key) => key.startsWith(`trainyobrain.player.${bo.player.id}.`)));
  assert.equal(currentPlayer().id, ada.player.id, 'the tab falls back to a remaining player');
  assert.equal(disk.getItem(statsKey), 'earlier');
  assert.equal(disk.getItem(arcadeArchiveKey), 'earlier archive');
  assert.equal(playerStorage(disk).getItem(playHistoryKey), 'ada history');
  assert.equal(playerStorage(disk).getItem(picturePickChoicesStarsKey), 'ada stars');
  assert(![...disk.stored.keys()].some((key) => key.includes(bo.player.id)));

  removePlayer(ada.player.id, disk);
  assert.equal(disk.getItem(statsKey), null, 'the owner of the earlier times takes them along');
  assert.equal(disk.getItem(arcadeArchiveKey), null);
  assert.equal(disk.getItem(picturePickChoicesStarsKey), null);
  assert.equal(disk.getItem(gridKey), null);
  assert(![...disk.stored.keys()].some((key) => key.includes(ada.player.id)));
  assert.deepEqual(readRoster(disk), { players: [], current: null });
});

test('a failed removal warns without retrying the key or stopping cleanup', (t) => {
  const disk = fresh({ [statsKey]: 'earlier' });
  const { player } = addPlayer('Ada', true, disk);
  playerStorage(disk).setItem(playHistoryKey, 'ada history');
  const failedKey = `trainyobrain.player.${player.id}.play-history.v1`;
  const laterKey = `trainyobrain.player.${player.id}.first-letter-play-history.v1`;
  disk.setItem(laterKey, 'first letter history');
  const removeItem = disk.removeItem;
  const removals = t.mock.method(disk, 'removeItem', (key) => {
    if (key === failedKey) throw new Error('Storage unavailable for this key');
    return removeItem(key);
  });

  const result = removePlayer(player.id, disk);
  assert.equal(result.ok, true);
  assert.equal(result.warning, "Some of Ada's saved data could not be erased.");
  assert.equal(removals.mock.calls.filter(({ arguments: [key] }) => key === failedKey).length, 1);
  assert.equal(disk.getItem(failedKey), 'ada history');
  assert.equal(disk.getItem(laterKey), null);
  assert.equal(disk.getItem(statsKey), null);
  assert.deepEqual(readRoster(disk), { players: [], current: null });
});

test('resetting arcade stats clears only the current player\'s history', async () => {
  const disk = fresh({ [statsKey]: 'rocket history' });
  const rocket = addPlayer('Rocket', true, disk);
  const tiger = addPlayer('Tiger', false, disk);
  playerStorage(disk).setItem(statsKey, 'tiger history');
  const locks = { request: (_name, _options, callback) => Promise.resolve(callback()) };
  assert.deepEqual(await resetArcadeHistory(playerStorage(disk), locks), { warning: '' });
  assert.deepEqual(JSON.parse(playerStorage(disk).getItem(statsKey)), { categories: {}, recent: [] });
  assert.equal(disk.getItem(statsKey), 'rocket history', 'Rocket keeps the earlier history');

  choosePlayer(rocket.player.id, disk);
  assert.equal(playerStorage(disk).getItem(statsKey), 'rocket history');
  disk.setItem(playersKey, JSON.stringify({ players: readRoster(disk).players.filter(({ id }) => id !== rocket.player.id), current: tiger.player.id }));
  assert.match((await resetArcadeHistory(playerStorage(disk), locks)).warning, /could not reset/, 'a removed player cannot be reset');
  assert.equal(disk.getItem(statsKey), 'rocket history');
});

test('a player removed in another tab cannot be saved to', () => {
  const disk = fresh();
  const ada = addPlayer('Ada', false, disk);
  addPlayer('Bo', false, disk);
  choosePlayer(ada.player.id, disk);
  const other = { ...readRoster(disk) };
  disk.setItem(playersKey, JSON.stringify({ players: other.players.filter(({ id }) => id !== ada.player.id), current: null }));
  assert.throws(() => playerStorage(disk).setItem(statsKey, 'lost'));
  assert.equal([...disk.stored.keys()].filter((key) => key.includes(ada.player.id)).length, 0);
});

test('destructive Stats operations reverify the selected scope after waiting for the lock', async () => {
  const disk = fresh({ [statsKey]: '{"recent":[],"categories":{}}' });
  const { player } = addPlayer('Rocket', true, disk);
  let enterLock;
  const locks = { request: (_name, _options, callback) => new Promise((resolve) => {
    enterLock = () => resolve(Promise.resolve().then(callback));
  }) };
  const target = () => statsWriteStorage(player, disk);
  const reset = resetArcadeHistory(target, locks);
  disk.setItem(playersKey, '{invalid');
  const before = [...disk.stored];
  enterLock();
  assert.match((await reset).warning, /ownership could not be verified/);
  assert.deepEqual([...disk.stored], before);

  const update = updateArcadeStars(target, { reviewedIds: [] }, locks);
  disk.setItem(playersKey, JSON.stringify({ players: [{ ...player, existing: false }], current: player.id }));
  const reassigned = [...disk.stored];
  enterLock();
  assert.match((await update).warning, /ownership could not be verified/);
  assert.deepEqual([...disk.stored], reassigned);

  disk.setItem(playersKey, JSON.stringify({ players: [player, { id: 'd'.repeat(32) }], current: player.id }));
  assert.throws(target, /ownership could not be verified/, 'do not infer ownership from a partial roster');
});

test('profile actions do not discard a malformed legacy claim, but switching still works in this tab', () => {
  const disk = fresh({ [statsKey]: 'claimed history' });
  const { player: owner } = addPlayer('Rocket', true, disk);
  const { player: other } = addPlayer('Tiger', false, disk);
  const roster = JSON.stringify({ players: [{ ...owner, id: 'invalid' }, other], current: other.id });
  disk.setItem(playersKey, roster);

  assert.equal(choosePlayer(other.id, disk).ok, true);
  assert.equal(currentPlayer().id, other.id);
  assert.equal(addPlayer('Owl', false, disk).ok, false);
  assert.equal(renamePlayer(other.id, 'New name', disk).ok, false);
  assert.equal(removePlayer(other.id, disk).ok, false);
  assert.equal(disk.getItem(playersKey), roster);
  assert.equal(disk.getItem(statsKey), 'claimed history');
  assert.throws(() => statsWriteStorage(null, disk), /ownership could not be verified/);
});

test('a roster claim queued ahead of reset owns the shared Stats keys before reset enters', async () => {
  const disk = fresh({ [statsKey]: 'legacy history' });
  const pending = new Map();
  const locks = { request(name, _options, callback) {
    const next = (pending.get(name) ?? Promise.resolve()).then(callback);
    pending.set(name, next);
    return next;
  } };
  const claim = withPlayerRosterWrite(() => addPlayer('Rocket', true, disk), locks);
  const reset = resetArcadeHistory(() => statsWriteStorage(null, disk), locks);
  assert.equal((await claim).player.existing, true);
  assert.match((await reset).warning, /ownership could not be verified/);
  assert.equal(disk.getItem(statsKey), 'legacy history');
});

test('another tab choosing a player does not redirect this tab', () => {
  const disk = fresh();
  const ada = addPlayer('Ada', false, disk);
  const bo = addPlayer('Bo', false, disk);
  choosePlayer(ada.player.id, disk);
  disk.setItem(playersKey, JSON.stringify({ ...readRoster(disk), current: bo.player.id }));
  loadPlayers(disk);
  assert.equal(currentPlayer().id, ada.player.id);
  resetPlayerSession();
  loadPlayers(disk);
  assert.equal(currentPlayer().id, bo.player.id, 'without sessionStorage a reload follows the remembered player');
});

test('a reload or link in this tab keeps its player even after another tab switches', () => {
  const tab = memory();
  resetPlayerSession(tab);
  const disk = memory();
  loadPlayers(disk);
  const ada = addPlayer('Ada', false, disk);
  const bo = addPlayer('Bo', false, disk);
  choosePlayer(ada.player.id, disk);
  disk.setItem(playersKey, JSON.stringify({ ...readRoster(disk), current: bo.player.id }));
  resetPlayerSession(tab);
  loadPlayers(disk);
  assert.equal(currentPlayer().id, ada.player.id, 'this tab stays Ada after a page load');

  resetPlayerSession(memory());
  loadPlayers(disk);
  assert.equal(currentPlayer().id, bo.player.id, 'a new tab starts with the player last chosen');

  disk.setItem(playersKey, JSON.stringify({ players: readRoster(disk).players.filter(({ id }) => id !== ada.player.id), current: bo.player.id }));
  resetPlayerSession(tab);
  loadPlayers(disk);
  assert.equal(currentPlayer().id, bo.player.id, 'a removed player falls back to the remembered one');
});

test('an unclaimed Guest stays selected on refresh and reload after another tab starts fresh', () => {
  const guestTab = memory();
  const disk = memory({ [statsKey]: 'guest history' });
  resetPlayerSession(guestTab);
  loadPlayers(disk);
  assert.equal(currentPlayer(), null);

  const otherTab = memory();
  resetPlayerSession(otherTab);
  loadPlayers(disk);
  const { player } = addPlayer('Ada', false, disk);
  const adaKey = `trainyobrain.player.${player.id}.arcade-stats.v1`;
  disk.setItem(adaKey, 'ada history');

  resetPlayerSession(guestTab);
  loadPlayers(disk);
  assert.equal(currentPlayer(), null, 'reload keeps the saved Guest selection');
  loadPlayers(disk);
  assert.equal(currentPlayer(), null, 'refresh keeps Guest selected');
  playerStorage(disk).setItem(statsKey, 'updated guest history');
  assert.equal(disk.getItem(statsKey), 'updated guest history');
  assert.equal(disk.getItem(adaKey), 'ada history');

  resetPlayerSession(memory());
  loadPlayers(disk);
  assert.equal(currentPlayer().id, player.id, 'a new tab follows the roster');
});

test('a remembered Guest falls back to the roster once another tab claims Guest data', () => {
  const guestTab = memory();
  const disk = memory({ [statsKey]: 'guest history' });
  resetPlayerSession(guestTab);
  loadPlayers(disk);
  const guestProgress = practiceWriteStorage(disk);

  resetPlayerSession(memory());
  const { player: owner } = addPlayer('Ada', true, disk);
  const { player: current } = addPlayer('Bo', false, disk);
  assert.equal(owner.existing, true);
  assert.throws(() => guestProgress.setItem(statsKey, 'overwrite claimed records'), /scope changed/);
  assert.equal(disk.getItem(statsKey), 'guest history');
  resetPlayerSession(guestTab);
  loadPlayers(disk);
  assert.equal(currentPlayer().id, current.id, 'fallback uses the roster selection, not the claimant');
});

test('Practice writes keep the originating Guest or player across selection changes', () => {
  const disk = fresh({ [gridKey]: 'guest' });
  const guest = practiceWriteStorage(disk);
  const { player: ada } = addPlayer('Ada', false, disk);
  const adaKey = `trainyobrain.player.${ada.id}.make-10.v1`;
  const captured = practiceWriteStorage(disk);
  const { player: bo } = addPlayer('Bo', false, disk);
  const boKey = `trainyobrain.player.${bo.id}.make-10.v1`;
  resetPlayerSession(memory());
  const freshTab = practiceWriteStorage(disk);

  guest.setItem(gridKey, 'still guest');
  captured.setItem(gridKey, 'still Ada');
  freshTab.setItem(gridKey, 'fresh tab is Bo');
  assert.equal(disk.getItem(gridKey), 'still guest');
  assert.equal(disk.getItem(adaKey), 'still Ada');
  assert.equal(disk.getItem(boKey), 'fresh tab is Bo');
});

test('Practice started without a verified selection cannot save to Guest after roster recovery', () => {
  for (const raw of ['{broken', '{"players":[{"id":"not-a-valid-id","existing":true}]}']) {
    const disk = fresh({ [playersKey]: raw, [gridKey]: 'guest' });
    const unavailable = practiceWriteStorage(disk);
    disk.removeItem(playersKey);
    loadPlayers(disk);
    assert.throws(() => unavailable.setItem(gridKey, 'unverified progress'), /could not be loaded/);
    assert.equal(disk.getItem(gridKey), 'guest');
    practiceWriteStorage(disk).setItem(gridKey, 'verified Guest progress');
    assert.equal(disk.getItem(gridKey), 'verified Guest progress');
  }
});

test('game settings reject an unresolved player and still save for explicit Guest and named players', () => {
  const id = 'a'.repeat(32);
  const tabKey = 'trainyobrain.tab-player.v1';
  const namedKey = `trainyobrain.player.${id}.game-settings.v1`;
  const validRoster = JSON.stringify({ players: [{ id, name: 'Ada', look: 0, existing: false }], current: id });
  const saved = JSON.stringify({ rounds: {}, games: {} });
  for (const raw of ['{broken', '{"players":[{"id":"invalid","existing":true}]}']) {
    const disk = memory({ [playersKey]: raw, [gameSettingsKey]: saved, [namedKey]: saved });
    resetPlayerSession(memory({ [tabKey]: id }));
    loadPlayers(disk);
    const unresolved = playerSettings(disk);
    assert.equal(unresolved.saveMode('regular'), cannotSave);
    disk.setItem(playersKey, validRoster);
    assert.equal(unresolved.saveMode('regular'), cannotSave, 'a captured unresolved scope stays unwritable');
    assert.equal(disk.getItem(gameSettingsKey), saved);
    assert.equal(disk.getItem(namedKey), saved);

    loadPlayers(disk);
    assert.equal(playerSettings(disk).saveMode('regular'), '');
    assert.equal(JSON.parse(disk.getItem(namedKey)).mode, 'regular');
    assert.equal(disk.getItem(gameSettingsKey), saved);
    resetPlayerSession(memory({ [tabKey]: '' }));
    loadPlayers(disk);
    assert.equal(playerSettings(disk).saveMode('arcade'), '');
    assert.equal(JSON.parse(disk.getItem(gameSettingsKey)).mode, 'arcade');
    assert.equal(JSON.parse(disk.getItem(namedKey)).mode, 'regular');
  }
});

test('an unreadable first load keeps the tab selection for later loads', () => {
  const tabKey = 'trainyobrain.tab-player.v1';
  const disk = fresh({ [gridKey]: 'guest' });
  const { player: ada } = addPlayer('Ada', false, disk);
  const adaKey = `trainyobrain.player.${ada.id}.make-10.v1`;
  const roster = disk.getItem(playersKey);

  const adaTab = memory({ [tabKey]: ada.id });
  resetPlayerSession(adaTab);
  disk.setItem(playersKey, '{broken');
  loadPlayers(disk);
  disk.removeItem(playersKey);
  loadPlayers(disk);
  loadPlayers(disk);
  resetPlayerSession(adaTab);
  const missingAda = practiceWriteStorage(disk);
  disk.setItem(playersKey, roster);
  assert.throws(() => missingAda.setItem(gridKey, 'Ada progress'), /could not be loaded/);
  assert.equal(disk.getItem(gridKey), 'guest');
  assert.equal(adaTab.getItem(tabKey), ada.id);

  const guestTab = memory({ [tabKey]: '' });
  resetPlayerSession(guestTab);
  disk.setItem(playersKey, '{broken');
  loadPlayers(disk);
  disk.setItem(playersKey, roster);
  loadPlayers(disk);
  assert.equal(currentPlayer(), null, 'explicit Guest survives roster recovery');
  practiceWriteStorage(disk).setItem(gridKey, 'Guest progress');
  assert.equal(disk.getItem(gridKey), 'Guest progress');
  assert.equal(disk.getItem(adaKey), null);

  resetPlayerSession(memory());
  disk.setItem(playersKey, '{broken');
  loadPlayers(disk);
  disk.setItem(playersKey, roster);
  loadPlayers(disk);
  assert.equal(currentPlayer().id, ada.id, 'a fresh tab still follows the roster');
});

test('Practice does not turn a missing remembered player into Guest on refresh or reload', () => {
  const tab = memory();
  const disk = memory({ [gridKey]: 'guest' });
  resetPlayerSession(tab);
  const { player } = addPlayer('Ada', false, disk);
  const roster = disk.getItem(playersKey);
  disk.removeItem(playersKey);
  resetPlayerSession(tab);
  loadPlayers(disk);
  loadPlayers(disk);
  resetPlayerSession(tab);
  const unavailable = practiceWriteStorage(disk);
  disk.setItem(playersKey, roster);
  loadPlayers(disk);
  assert.throws(() => unavailable.setItem(gridKey, 'unverified progress'), /could not be loaded/);
  assert.equal(disk.getItem(gridKey), 'guest');
  assert.equal(currentPlayer().id, player.id, 'a new game after roster recovery sees the remembered player');
});

test('a damaged roster is left alone and play continues on the original keys', () => {
  const disk = fresh({ [playersKey]: '{broken', [statsKey]: 'earlier' });
  assert.equal(loadPlayers(disk).roster, null);
  assert.match(loadPlayers(disk).warning, /could not be loaded/);
  assert.equal(addPlayer('Ada', true, disk).ok, false);
  assert.equal(disk.getItem(playersKey), '{broken');
  assert.equal(playerStorage(disk).getItem(statsKey), 'earlier');
  playerStorage(disk).setItem(statsKey, 'still saving');
  assert.equal(disk.getItem(statsKey), 'still saving');
});

test('odd roster entries are repaired and only one player owns the earlier times', () => {
  const id = (digit) => digit.repeat(32);
  const disk = memory({
    [playersKey]: JSON.stringify({
      players: [
        { id: id('a'), name: 'Ada', look: 0, existing: true },
        { id: id('a'), name: 'Copy', look: 1 },
        { id: 'not-an-id', name: 'Bad' },
        { id: id('b'), name: '\u0000\u200b', look: 99, existing: true },
        'nonsense',
      ],
      current: 'missing',
    }),
  });
  const roster = readRoster(disk);
  assert.deepEqual(roster.players.map(({ name, existing }) => [name, existing]), [['Ada', true], ['Player 4', false]]);
  assert.equal(roster.current, id('a'));
  assert.equal(roster.players[1].look, 3);
});

test('blocked storage never throws', () => {
  resetPlayerSession();
  const blocked = {
    getItem() { throw new DOMException('blocked', 'SecurityError'); },
    setItem() { throw new DOMException('blocked', 'SecurityError'); },
    removeItem() { throw new DOMException('blocked', 'SecurityError'); },
  };
  assert.equal(hasEarlierData(blocked), false);
  assert.equal(loadPlayers(blocked).roster, null);
  assert.equal(addPlayer('Ada', false, blocked).ok, false);
  assert.equal(currentPlayer(), null);
});

test('a full browser still switches players in this tab', () => {
  const disk = fresh();
  const ada = addPlayer('Ada', false, disk);
  addPlayer('Bo', false, disk);
  disk.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError'); };
  const chosen = choosePlayer(ada.player.id, disk);
  assert.equal(chosen.ok, true);
  assert.match(chosen.warning, /could not remember/);
  assert.equal(currentPlayer().id, ada.player.id);
  assert.equal(addPlayer('Cy', false, disk).ok, false);
});

test('names lose invisible characters and stay short', () => {
  assert.equal(cleanName('  Ada\u0000 \u202e Lovelace\n'), 'Ada Lovelace');
  assert.equal(cleanName('x'.repeat(40)), 'x'.repeat(20));
  assert.equal(cleanName('👩‍👩‍👧‍👦'.repeat(25)).length <= 60, true);
  assert.equal(cleanName('\u200b'), '');
  assert.equal(addPlayer('   ', false, memory()).ok, false);
});
