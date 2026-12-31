import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arcadeStatsKey, bestSavedScore, dayParam, loadArcadeHistory, localDay, neighborDays, parseDayParam, recentRunLimit,
  recordedDays, recordedDayStreak, resetArcadeHistory, saveArcadeRun, savedRuns, summarizeArcadeRuns, updateArcadeStars, usualTime,
} from '../src/arcade-stats.ts';
import {
  arcadeArchiveKey, arcadeStarsKey, gameSettingsKey, picturePickChoicesArchiveKey, picturePickChoicesStarsKey,
  picturePickChoicesStatsKey, picturePickStatsKey, playersKey, playerStorage,
} from '../src/players.ts';
import { suggestPractice } from '../src/practice-suggestion.ts';

function storage() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key) };
}

const quicksum = 'quicksum:2:9';
const immediateLock = { request: (_name, _options, write) => write() };
function run(id, times, category = quicksum) {
  return { id: id.toString(16).padStart(32, '0'), date: Date.UTC(2026, 0, id), category, times };
}

test('recorded streak counts distinct local days across DST and stops at a gap', () => {
  const priorTimezone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    const dates = [
      '2026-03-06T23:59:00-08:00', '2026-03-07T22:59:00-08:00',
      '2026-03-07T23:59:00-08:00', '2026-03-08T23:59:00-07:00',
      '2026-03-04T12:00:00-08:00',
    ].map((date) => ({ date: Date.parse(date) }));
    assert.equal(recordedDayStreak(dates, Date.parse('2026-03-08T23:59:00-07:00')), 3);
    assert.equal(recordedDayStreak(dates, Date.parse('2026-03-09T00:00:00-07:00')), 3, 'yesterday keeps the streak');
    assert.equal(recordedDayStreak(dates, Date.parse('2026-03-10T00:00:00-07:00')), 0);
  } finally {
    if (priorTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = priorTimezone;
  }
});

test('best saved score compares the fraction only within matching settings', () => {
  const runs = [
    { ...run(1, [1, 1, 1]), firstTries: [true, true, false] },
    { ...run(2, [1, 1]), firstTries: [true, true] },
    run(3, [1, 1, 1]),
    { ...run(4, [1, 1, 1, 1], 'quicksum:2:20'), firstTries: [true, true, true, true] },
  ];
  assert.deepEqual(bestSavedScore(runs, quicksum), { correct: 2, recorded: 2 });
  assert.deepEqual(bestSavedScore([runs[0], { ...run(5, [1]), firstTries: [true] }], quicksum),
    { correct: 1, recorded: 1 }, 'a higher fraction wins even with fewer correct answers');
  assert.equal(bestSavedScore([runs[2]], quicksum), undefined);
});

test('saves completed runs once and compares per-run averages only at matching settings', async () => {
  const disk = storage();
  const first = run(1, [1000, 3000, 2000]);
  assert.deepEqual(await saveArcadeRun(first, disk, immediateLock), { best: false, warning: '' });
  assert.equal((await saveArcadeRun(run(2, [1500]), disk, immediateLock)).best, true);
  assert.equal((await saveArcadeRun(run(3, [500], 'quicksum:2:10'), disk, immediateLock)).best, false);
  assert.equal((await saveArcadeRun(run(4, [1500]), disk, immediateLock)).best, false, 'ties are not new records');
  await saveArcadeRun(first, disk, immediateLock);
  const { history } = loadArcadeHistory(disk);
  assert.equal(history.recent.length, 4);
  assert.deepEqual(history.recent.at(-1), first);
  assert.equal(history.categories[quicksum].count, 3);
  assert.equal(history.categories[quicksum].bestAverage, 1500);
  assert.equal(history.categories[quicksum].fastestQuestion, 1000);
  assert.equal(usualTime(history.categories[quicksum].recentAverages), 1500);
  assert.equal(usualTime([2000, 1500]), 1750);
});

test('Picture Pick difficulty records are isolated from legacy scores and suggest the matching practice', async () => {
  const disk = storage();
  await saveArcadeRun({ ...run(1, [2000], 'picturepick'), firstTries: [false] }, disk, immediateLock);
  const legacy = disk.getItem(picturePickStatsKey);
  for (const count of [2, 3]) {
    const current = { ...run(count, [1000], `picturepick:${count}`), firstTries: [true] };
    assert.equal((await saveArcadeRun(current, disk, immediateLock)).warning, '');
    assert.equal(suggestPractice(current).settings.picturepick, count);
  }
  assert.equal(disk.getItem(picturePickStatsKey), legacy, 'older builds can read the original history unchanged');
  assert.equal(JSON.parse(disk.getItem(picturePickChoicesStatsKey)).recent.length, 2);
  assert.equal(loadArcadeHistory(disk).history.recent.length, 3);
  assert.equal(suggestPractice({ ...run(4, [2000], 'picturepick'), firstTries: [false] }).settings.picturepick, 3);
  assert.equal(suggestPractice({ ...run(5, [2000], 'picturepick:3'), firstTries: [false] }).settings.picturepick, 2);
  assert.equal((await resetArcadeHistory(disk, immediateLock)).warning, '');
  assert.equal(loadArcadeHistory(disk).history.recent.length, 0);
});

test('overlapping saves retain both runs and compare the second against the first', async () => {
  const disk = storage();
  let release;
  let queue = new Promise((resolve) => { release = resolve; });
  const locks = {
    request: (name, _options, write) => {
      assert.equal(name, arcadeStatsKey);
      queue = queue.then(write);
      return queue;
    },
  };
  const first = saveArcadeRun(run(1, [2000]), disk, locks);
  const second = saveArcadeRun(run(2, [800]), disk, locks);
  assert.equal(disk.getItem(arcadeStatsKey), null);
  release();
  assert.deepEqual(await Promise.all([first, second]), [
    { best: false, warning: '' }, { best: true, warning: '' },
  ]);
  const { history } = loadArcadeHistory(disk);
  assert.deepEqual(history.recent.map(({ times }) => times), [[800], [2000]]);
  assert.equal(history.categories[quicksum].count, 2);
  assert.equal(history.categories[quicksum].bestAverage, 800);
});

test('trims across games and removes bests and counts for discarded runs', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [300, 500], 'frame:5:count'), disk, immediateLock);
  for (let i = 2; i <= recentRunLimit + 1; i++) await saveArcadeRun(run(i, [2000]), disk, immediateLock);
  const { history } = loadArcadeHistory(disk);
  assert.equal(history.recent.length, recentRunLimit);
  assert.ok(history.recent.every(({ category }) => category === quicksum));
  assert.equal(history.categories['frame:5:count'], undefined);
  assert.equal(history.categories[quicksum].count, recentRunLimit);
  assert.equal(history.categories[quicksum].recentAverages.length, 10);
});

test('summarizes all retained histories once and weights time by recorded questions', async () => {
  const disk = storage();
  const word = run(1, [1000, 2000, 3000], 'wordmix:3');
  await saveArcadeRun(word, disk, immediateLock);
  assert.equal((await updateArcadeStars(disk, { id: word.id, starred: true }, immediateLock)).warning, '');
  for (let i = 2; i <= recentRunLimit + 1; i++) {
    await saveArcadeRun(run(i, [1000], i % 2 ? quicksum : 'quicksum:2:20'), disk, immediateLock);
  }
  const { history } = loadArcadeHistory(disk);
  assert.equal(history.recent.length, recentRunLimit + 1);
  assert.equal(history.recent.at(-1).category, 'wordmix:3');
  const totals = summarizeArcadeRuns(history.recent);
  assert.deepEqual(totals.byGame.get('quicksum'), { runs: 10, rounds: 10 });
  assert.deepEqual(totals.byGame.get('wordmix'), { runs: 1, rounds: 3 });
  assert.equal(totals.rounds, 13);
  assert.equal(totals.milliseconds, 16000);
  assert.equal(totals.average, 16000 / 13);
  assert.equal(summarizeArcadeRuns([]).average, null);
});

test('retains first-try outcomes alongside legacy times and weights scores by recorded question', async () => {
  const disk = storage();
  const legacy = run(1, [1000, 1000]);
  const mixed = { ...run(2, [900, 1100, 350]), firstTries: [true, false, false] };
  const clean = { ...run(3, [4200], 'frame:5:count'), firstTries: [true] };
  for (const entry of [legacy, mixed, clean]) assert.equal((await saveArcadeRun(entry, disk, immediateLock)).warning, '');
  for (const firstTries of [[true], [true, 'false', false]]) {
    assert.match((await saveArcadeRun({ ...mixed, firstTries }, disk, immediateLock)).warning, /could not save/);
  }
  const { history } = loadArcadeHistory(disk);
  assert.deepEqual(history.recent, [clean, mixed, legacy]);
  const { firstTry, recorded, scoredRuns, rounds } = summarizeArcadeRuns(history.recent);
  assert.deepEqual({ firstTry, recorded, scoredRuns, rounds }, { firstTry: 2, recorded: 4, scoredRuns: 2, rounds: 6 });
  assert.equal(summarizeArcadeRuns([legacy]).recorded, 0);
});

test('retains step-level answer review without making review metadata required for timing', async () => {
  const disk = storage();
  const reviewed = { ...run(1, [1200]), firstTries: [false], answers: [[
    { prompt: 'Boxes in the array?', submitted: '3', correct: '4' },
    { prompt: 'Tiles in the array?', submitted: '8', correct: '8' },
  ]] };
  const { answers, ...timed } = { ...reviewed, ...run(2, [900]) };
  assert.equal((await saveArcadeRun(reviewed, disk, immediateLock)).warning, '');
  const saved = await saveArcadeRun({ ...timed, answers: [[], ...answers] }, disk, immediateLock);
  assert.equal(saved.best, true);
  assert.match(saved.warning, /times were saved, but answer review is unavailable/);
  assert.deepEqual(loadArcadeHistory(disk).history.recent, [timed, reviewed]);
  const stored = JSON.parse(disk.getItem(arcadeStatsKey));
  stored.recent[1].answers = [[{ submitted: 3 }]];
  disk.setItem(arcadeStatsKey, JSON.stringify(stored));
  const { answers: _ignored, ...legacy } = reviewed;
  assert.deepEqual(loadArcadeHistory(disk).history.recent, [timed, legacy]);
});

test('suggests a supported lower setup after retries, keeps clean setups and treats unknowns neutrally', () => {
  const suggestion = (category, firstTries) => suggestPractice({ ...run(1, [1000], category), firstTries });
  assert.deepEqual(suggestion('quicksum:3:9', [false]).settings.quicksum, { addends: 2, maximum: 5 });
  assert.deepEqual(suggestion('quicksum:2:4', [false]).settings.quicksum, { addends: 2, maximum: 3 });
  assert.deepEqual(suggestion('grid:easy:perfect', [false]).settings.grid, { level: 'beginner', mode: 'perfect', timed: false });
  assert.deepEqual(suggestion('frame:5:missing', [true]).settings.frame, { size: 5, mode: 'missing' });
  assert.match(suggestion('frame:5:missing', [true]).reason, /consistency/);
  assert.match(suggestion('quicksum:4:20').reason, /starting setup/);
  assert.deepEqual(suggestion('multiply:9:4', [true]).settings.multiply, { maximum: 5, choiceCount: 5 });
  assert.match(suggestion('multiply:9:4', [true]).reason, /starting setup/);
});

test('missing storage history is empty; damaged history is not overwritten and failed saves warn', async () => {
  const disk = storage();
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
  for (const damaged of ['{"', '{"categories":{"quicksum:2:9":{"count":1}},"recent":[]}']) {
    disk.setItem(arcadeStatsKey, damaged);
    assert.ok(loadArcadeHistory(disk).archiveWarning);
    assert.ok((await saveArcadeRun(run(1, [100]), disk, immediateLock)).warning);
    assert.equal(disk.getItem(arcadeStatsKey), damaged);
  }
  disk.setItem('regular-play', 'unchanged');
  const blocked = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.ok((await saveArcadeRun(run(1, [100]), blocked, immediateLock)).warning);
  const unavailableLock = { request: () => Promise.reject(new DOMException('Lock unavailable', 'TimeoutError')) };
  assert.ok((await saveArcadeRun(run(1, [100]), disk, unavailableLock)).warning);
  assert.equal(disk.getItem('regular-play'), 'unchanged');
});

test('only a faster run than the saved best average is a new best', async () => {
  const disk = storage();
  assert.equal((await saveArcadeRun(run(1, [2000]), disk, immediateLock)).best, false, 'a first run sets the mark');
  assert.equal((await saveArcadeRun(run(2, [2500]), disk, immediateLock)).best, false, 'slower');
  assert.equal((await saveArcadeRun(run(3, [2000]), disk, immediateLock)).best, false, 'equal');
  assert.equal((await saveArcadeRun(run(4, [1000, 2999]), disk, immediateLock)).best, true, 'better average');
});

test('each arcade game sets and beats its own personal best', async () => {
  const disk = storage();
  const games = ['grid:easy:leftovers', 'frame:5:count', 'bonds:5:20', 'quicksum:5:20'];
  for (const [index, category] of games.entries()) {
    const time = 4000 - index * 1000;
    assert.deepEqual(await saveArcadeRun(run(index + 1, [time], category), disk, immediateLock),
      { best: false, warning: '' }, `the first ${category} run sets the mark even when faster than other games`);
  }
  for (const [index, category] of games.entries()) {
    const time = 3900 - index * 1000;
    assert.deepEqual(await saveArcadeRun(run(games.length + index + 1, [time], category), disk, immediateLock),
      { best: true, warning: '' }, `beating the ${category} record does not require beating another game's time`);
  }
  const { history } = loadArcadeHistory(disk);
  assert.deepEqual(games.map((category) => history.categories[category].bestAverage), [3900, 2900, 1900, 900]);
});

test('reset clears arcade totals and bests, preserves player Practice data, and accepts fresh runs', async () => {
  const raw = storage();
  const player = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
  raw.setItem(playersKey, JSON.stringify({ players: [player], current: player.id }));
  const disk = playerStorage(raw, player);
  const grid = { level: 'easy', mode: 'leftovers', timed: true };
  const practice = [
    ['trainyobrain.make-10.v1', JSON.stringify({
      preferences: { ...grid, sound: true }, records: { boards: 1, groups: 3, best: { 'easy:leftovers:board': 800 } },
    })],
    [gameSettingsKey, JSON.stringify({ mode: 'regular', rounds: {}, games: { grid } })],
  ];
  for (const [key, value] of practice) disk.setItem(key, value);
  for (const [index, category] of ['grid:easy:leftovers', 'frame:5:count', 'bonds:5:20', quicksum].entries()) {
    assert.equal((await saveArcadeRun(run(index + 1, [1000], category), disk, immediateLock)).warning, '');
  }
  assert.deepEqual(await resetArcadeHistory(disk, immediateLock), { warning: '' });
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
  for (const [key, value] of practice) assert.equal(disk.getItem(key), value, key);
  assert.deepEqual(await saveArcadeRun(run(5, [2000]), disk, immediateLock), { best: false, warning: '' });
  assert.equal(loadArcadeHistory(disk).history.categories[quicksum].count, 1);
});

test('WordMix stats separate caps without writing an unsupported category to older game history', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [1200]), disk, immediateLock);
  const original = disk.getItem(arcadeStatsKey);
  assert.equal((await saveArcadeRun(run(2, [1500], 'wordmix:3'), disk, immediateLock)).warning, '');
  assert.equal((await saveArcadeRun(run(3, [500], 'wordmix:7'), disk, immediateLock)).best, false);
  assert.equal((await saveArcadeRun(run(4, [900], 'wordmix:3'), disk, immediateLock)).best, true);
  assert.ok((await saveArcadeRun(run(5, [100], 'wordmix:8'), disk, immediateLock)).warning);
  assert.equal(disk.getItem(arcadeStatsKey), original);
  const { history } = loadArcadeHistory(disk);
  assert.deepEqual(history.recent.map(({ category }) => category), ['wordmix:3', 'wordmix:7', 'wordmix:3', quicksum]);
  assert.equal(history.categories['wordmix:3'].bestAverage, 900);
  assert.equal(history.categories['wordmix:7'].count, 1);
  assert.deepEqual(await resetArcadeHistory(disk, immediateLock), { warning: '' });
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
});

test('First Letter records stay separate from older histories and are reset with them', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [1200]), disk, immediateLock);
  await saveArcadeRun(run(2, [1500], 'wordmix:3'), disk, immediateLock);
  await saveArcadeRun(run(3, [1000], 'missing:1-10'), disk, immediateLock);
  const olderKeys = [arcadeStatsKey, 'trainyobrain.wordmix-arcade.v1', 'trainyobrain.missing-number-arcade.v1'];
  const old = olderKeys.map(disk.getItem);
  assert.equal((await saveArcadeRun(run(4, [500], 'firstletter'), disk, immediateLock)).warning, '');
  assert.deepEqual(olderKeys.map(disk.getItem), old);
  assert.deepEqual(loadArcadeHistory(disk).history.recent.map(({ category }) => category),
    ['firstletter', 'missing:1-10', 'wordmix:3', quicksum]);
  await resetArcadeHistory(disk, immediateLock);
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
});

test('reset serializes with saves, and storage or locking failures preserve saved history and warn', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [1000]), disk, immediateLock);
  const saved = disk.getItem(arcadeStatsKey);
  const blocked = { getItem: disk.getItem, setItem: () => { throw new Error('denied'); } };
  assert.ok((await resetArcadeHistory(blocked, immediateLock)).warning);
  const unavailableLock = { request: () => Promise.reject(new Error('timeout')) };
  assert.ok((await resetArcadeHistory(disk, unavailableLock)).warning);
  assert.ok((await resetArcadeHistory(disk, null)).warning);
  assert.equal(disk.getItem(arcadeStatsKey), saved);
  let release;
  let queue = new Promise((resolve) => { release = resolve; });
  const locks = { request: (name, _options, write) => {
    assert.equal(name, arcadeStatsKey);
    queue = queue.then(write);
    return queue;
  } };
  const pendingSave = saveArcadeRun(run(2, [900]), disk, locks);
  const reset = resetArcadeHistory(disk, locks);
  release();
  await Promise.all([pendingSave, reset]);
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
});

test('day parameters round-trip local calendar days and reject impossible dates', () => {
  const priorTimezone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    const lateNight = localDay(Date.parse('2026-03-07T23:59:00-08:00'));
    assert.equal(dayParam(lateNight), '2026-03-07', 'late evening stays on its local date even though UTC has moved on');
    assert.equal(dayParam(localDay(Date.parse('2026-03-08T00:00:00-08:00'))), '2026-03-08');
    assert.equal(parseDayParam('2026-03-07'), lateNight);
    for (const invalid of [null, '', '2026-02-30', '2026-3-7', '2026-03-07T00:00', 'today']) assert.equal(parseDayParam(invalid), null);
    const days = recordedDays([run(3, [1]), run(1, [1]), run(3, [1]), run(7, [1])].map((saved, index) => ({ ...saved, id: String(index) })));
    assert.equal(days.length, 3);
    assert.deepEqual(neighborDays(days, days[1]), { previous: days[0], next: days[2] });
    assert.deepEqual(neighborDays(days, days[1] + 1), { previous: days[1], next: days[2] }, 'an empty day still finds its neighbors');
    assert.deepEqual(neighborDays(days, days[0]), { previous: undefined, next: days[1] });
  } finally {
    if (priorTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = priorTimezone;
  }
});

function legacyStorage() {
  const disk = storage();
  const runs = Array.from({ length: 35 }, (_, i) => run(i + 1, [i + 1])).reverse();
  disk.setItem(arcadeStatsKey, JSON.stringify({
    categories: { [quicksum]: { count: 35, bestAverage: 1, fastestQuestion: 1, recentAverages: runs.slice(0, 10).map(({ times }) => times[0]).reverse() } },
    recent: runs.slice(0, 30),
  }));
  disk.setItem(arcadeArchiveKey, JSON.stringify({ runs: runs.slice(30) }));
  return disk;
}

test('Picture Pick separates new stars and archive overflow from rollback-readable lists', async () => {
  const disk = legacyStorage();
  const hard = run(36, [1], 'picturepick');
  const choices = Array.from({ length: 31 }, (_, i) => run(i + 37, [1], `picturepick:${i % 2 + 2}`));
  await saveArcadeRun(hard, disk, immediateLock);
  for (const choice of choices) await saveArcadeRun(choice, disk, immediateLock);
  for (const { id } of [hard, ...choices.slice(0, 2)]) {
    assert.equal((await updateArcadeStars(disk, { id, starred: true }, immediateLock)).warning, '');
  }
  assert.deepEqual(JSON.parse(disk.getItem(arcadeStarsKey)).runs, [hard]);
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)).runs.map(({ category }) => category),
    Array(5).fill(quicksum));
  assert.deepEqual(JSON.parse(disk.getItem(picturePickChoicesArchiveKey)).runs, choices.slice(0, 1));
  assert.deepEqual(JSON.parse(disk.getItem(picturePickChoicesStarsKey)).runs, choices.slice(0, 2).reverse());
  assert.deepEqual(loadArcadeHistory(disk).starred, new Set([hard.id, ...choices.slice(0, 2).map(({ id }) => id)]));
  assert.equal((await resetArcadeHistory(disk, immediateLock)).warning, '');
  assert.deepEqual(loadArcadeHistory(disk).history.recent, []);
  for (const key of [picturePickChoicesArchiveKey, picturePickChoicesStarsKey]) {
    assert.deepEqual(JSON.parse(disk.getItem(key)), { runs: [] });
  }
});

test('partial Picture Pick saves archive displaced choice runs without touching the legacy archive', async () => {
  const disk = legacyStorage();
  disk.setItem('trainyobrain.wordmix-arcade.v1', 'corrupt');
  const legacy = disk.getItem(arcadeArchiveKey);
  const choices = Array.from({ length: 31 }, (_, i) => run(i + 36, [1], `picturepick:${i % 2 + 2}`));
  for (const choice of choices) {
    assert.match((await saveArcadeRun(choice, disk, immediateLock)).warning, /times were saved/);
  }
  assert.deepEqual(JSON.parse(disk.getItem(picturePickChoicesArchiveKey)).runs, choices.slice(0, 1));
  assert.equal(disk.getItem(arcadeArchiveKey), legacy);
});

test('previews legacy trim without writing and migrates archive only after update', async () => {
  const disk = legacyStorage();
  const before = [disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)];
  const preview = loadArcadeHistory(disk);
  assert.equal(preview.trimCount, 25);
  assert.equal(preview.history.categories[quicksum].bestAverage, 26);
  assert.deepEqual([disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)], before);
  assert.match((await saveArcadeRun(run(36, [40], 'wordmix:3'), disk, immediateLock)).warning, /review the new history limit/);
  const keys = [arcadeStatsKey, arcadeArchiveKey, arcadeStarsKey, 'trainyobrain.wordmix-arcade.v1'];
  const afterSave = keys.map((key) => disk.getItem(key));
  const refreshed = loadArcadeHistory(disk).pendingRuns.map(({ id }) => id);
  const stale = await updateArcadeStars(disk, { reviewedIds: preview.pendingRuns.map(({ id }) => id) }, immediateLock);
  assert.equal(refreshed.length, 26);
  assert.deepEqual(stale.review.map(({ id }) => id), refreshed);
  assert.deepEqual(keys.map((key) => disk.getItem(key)), afterSave);
  assert.deepEqual(await updateArcadeStars(disk, { reviewedIds: refreshed }, immediateLock), { review: null, warning: '' });
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)), { runs: [] });
  assert.equal(loadArcadeHistory(disk).trimCount, 0);
  assert.deepEqual(savedRuns(loadArcadeHistory(disk)).map(({ id }) => id),
    Array.from({ length: 10 }, (_, i) => run(36 - i, [1]).id));
});

test('an older build reset stays reset after upgrade and another save', async () => {
  const raw = storage();
  const first = { id: 'a'.repeat(32), name: 'Tiger', look: 1, existing: false };
  const second = { id: 'b'.repeat(32), name: 'Panda', look: 2, existing: false };
  raw.setItem(playersKey, JSON.stringify({ players: [first, second], current: first.id }));
  const disk = playerStorage(raw, first);
  const other = playerStorage(raw, second);
  const starred = run(1, [100]);
  for (const target of [disk, other]) {
    assert.equal((await saveArcadeRun(starred, target, immediateLock)).warning, '');
    assert.equal((await saveArcadeRun(run(2, [200]), target, immediateLock)).warning, '');
    assert.deepEqual(await updateArcadeStars(target, { id: starred.id, starred: true }, immediateLock),
      { review: null, warning: '' });
  }
  // The older build resets the history key but doesn't know about the star list.
  disk.setItem(arcadeStatsKey, JSON.stringify({ categories: {}, recent: [] }));

  const assertHistory = (target, expected, stars) => {
    const loaded = loadArcadeHistory(target);
    assert.deepEqual(savedRuns(loaded), expected);
    assert.deepEqual(loaded.starred, new Set(stars));
    assert.equal(loaded.history.categories[quicksum]?.count ?? 0, expected.length);
    assert.equal(summarizeArcadeRuns(savedRuns(loaded)).rounds, expected.length);
  };
  assertHistory(disk, [], []);
  const fresh = run(3, [300]);
  assert.deepEqual(await saveArcadeRun(fresh, disk, immediateLock), { best: false, warning: '' });
  assertHistory(disk, [fresh], []);
  assert.deepEqual(JSON.parse(disk.getItem(arcadeStarsKey)), { runs: [] });
  assertHistory(other, [run(2, [200]), starred], [starred.id]);
});

test('a supported star survives pruning and destructive unstar requires confirmation', async () => {
  const disk = storage();
  const old = { ...run(1, [10]), answers: [[{ prompt: '2+2', submitted: '4' }]] };
  await saveArcadeRun(old, disk, immediateLock);
  await updateArcadeStars(disk, { id: old.id, starred: true }, immediateLock);
  for (let i = 2; i <= 11; i++) await saveArcadeRun(run(i, [100]), disk, immediateLock);
  assert.deepEqual(savedRuns(loadArcadeHistory(disk)).at(-1), old);
  const change = { id: old.id, starred: false };
  assert.deepEqual((await updateArcadeStars(disk, change, immediateLock)).review, [old]);
  assert.equal(loadArcadeHistory(disk).starred.has(old.id), true);
  assert.deepEqual(await updateArcadeStars(disk, { ...change, reviewedIds: [old.id] }, immediateLock), { review: null, warning: '' });
  assert.equal(savedRuns(loadArcadeHistory(disk)).some(({ id }) => id === old.id), false);
  const latest = run(11, [100]);
  await updateArcadeStars(disk, { id: latest.id, starred: true }, immediateLock);
  const other = storage();
  await saveArcadeRun(old, other, immediateLock);
  await resetArcadeHistory(disk, immediateLock);
  assert.deepEqual(JSON.parse(disk.getItem(arcadeStarsKey)), { runs: [] });
  assert.deepEqual(savedRuns(loadArcadeHistory(disk)), []);
  assert.deepEqual(savedRuns(loadArcadeHistory(other)), [old]);
});

test('unstar reviews the displaced run and rejects a different removal after another save', async () => {
  const disk = storage();
  for (let i = 1; i <= 11; i++) {
    await saveArcadeRun(run(i, [i]), disk, immediateLock);
    if (i === 4) await updateArcadeStars(disk, { id: run(i, [i]).id, starred: true }, immediateLock);
  }
  const change = { id: run(4, [4]).id, starred: false };
  const keys = [arcadeStatsKey, arcadeStarsKey];
  const raw = () => keys.map((key) => disk.getItem(key));
  const before = raw();
  const preview = await updateArcadeStars(disk, change, immediateLock);
  assert.deepEqual(preview.review, [run(1, [1])]);
  assert.deepEqual(raw(), before);

  await saveArcadeRun(run(12, [12]), disk, immediateLock);
  const afterSave = raw();
  const stale = await updateArcadeStars(disk, { ...change, reviewedIds: preview.review.map(({ id }) => id) }, immediateLock);
  assert.deepEqual(stale.review, [run(2, [2])]);
  assert.deepEqual(raw(), afterSave);

  assert.deepEqual(await updateArcadeStars(disk, { ...change, reviewedIds: [run(2, [2]).id] }, immediateLock),
    { review: null, warning: '' });
  assert.deepEqual(JSON.parse(disk.getItem(arcadeStatsKey)).recent,
    Array.from({ length: 10 }, (_, i) => run(12 - i, [12 - i])));
  assert.deepEqual(JSON.parse(disk.getItem(arcadeStarsKey)), { runs: [] });
});

test('starring and confirmed unstar leave unrelated legacy runs pending migration', async () => {
  const disk = legacyStorage();
  const oldest = run(1, [1]);
  const recent = run(35, [35]);
  assert.equal((await updateArcadeStars(disk, { id: recent.id, starred: true }, immediateLock)).warning, '');
  assert.equal(loadArcadeHistory(disk).trimCount, 24);
  await updateArcadeStars(disk, { id: oldest.id, starred: true }, immediateLock);
  const change = { id: oldest.id, starred: false };
  assert.deepEqual((await updateArcadeStars(disk, change, immediateLock)).review, [oldest]);
  assert.deepEqual(await updateArcadeStars(disk, { ...change, reviewedIds: [oldest.id] }, immediateLock), { review: null, warning: '' });
  const after = loadArcadeHistory(disk);
  assert.equal(after.trimCount, 23);
  assert.deepEqual([...after.starred], [recent.id]);
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)).runs.map(({ id }) => id),
    [5, 4, 3, 2].map((index) => run(index, [index]).id));
});

test('failed star migration rolls back legacy writes and corrupt archives are not overwritten', async () => {
  const disk = legacyStorage();
  const compact = disk.getItem(arcadeStatsKey);
  disk.setItem(arcadeStatsKey, JSON.stringify(JSON.parse(compact), null, 2));
  const before = [disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)];
  let statsAtFailure;
  const full = { ...disk, setItem: (key, value) => {
    if (key === arcadeStarsKey) {
      statsAtFailure = disk.getItem(arcadeStatsKey);
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    }
    disk.setItem(key, value);
  } };
  assert.ok((await updateArcadeStars(full, { id: run(35, [1]).id, starred: true }, immediateLock)).warning);
  assert.equal(statsAtFailure, compact, 'the stats write reached storage before the stars write failed');
  assert.deepEqual([disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)], before);
  assert.equal(disk.getItem(arcadeStarsKey), null);

  disk.setItem(arcadeArchiveKey, '{"runs":[{"id":"broken"}]}');
  const existingStars = JSON.stringify({ runs: [run(1, [1])] });
  disk.setItem(arcadeStarsKey, existingStars);
  const existingHistory = disk.getItem(arcadeStatsKey);
  const newest = { ...run(36, [1000]), answers: [[{ prompt: '2 + 3', submitted: '5' }]] };
  assert.match((await saveArcadeRun(newest, disk, immediateLock)).warning, /could not save/);
  assert.equal(disk.getItem(arcadeStatsKey), existingHistory);
  assert.equal(disk.getItem(arcadeArchiveKey), '{"runs":[{"id":"broken"}]}');
  assert.equal(disk.getItem(arcadeStarsKey), existingStars);
  const loaded = loadArcadeHistory(disk);
  assert.equal(loaded.warning, '');
  assert.ok(loaded.archiveWarning);
  assert.equal(loaded.history.recent.length, 31);
  assert.deepEqual(loaded.history.recent[0], run(35, [35]));
  assert.equal(loaded.history.recent.at(-1).id, run(1, [1]).id);
  assert.deepEqual([...loaded.starred], [run(1, [1]).id]);
});

test('an archive read failure blocks displacement without changing saved runs and allows retry', async () => {
  const disk = storage();
  const blocked = { ...disk, getItem: (key) => {
    if (key === arcadeArchiveKey) throw new Error('Blocked archive read');
    return disk.getItem(key);
  } };
  const runs = Array.from({ length: 31 }, (_, i) => ({
    ...run(i + 1, [1000 + i]),
    firstTries: [i % 2 === 0],
    answers: [[{ prompt: '2 + 3', submitted: i % 2 === 0 ? '5' : '4' }]],
  }));
  disk.setItem(arcadeArchiveKey, '{"runs": []}');
  for (const entry of runs.slice(0, 30)) {
    assert.match((await saveArcadeRun(entry, blocked, immediateLock)).warning, /times were saved/);
  }
  const keys = [arcadeStatsKey, arcadeArchiveKey, arcadeStarsKey];
  const before = keys.map((key) => disk.getItem(key));
  const newest = runs.at(-1);
  assert.deepEqual(await saveArcadeRun(newest, blocked, immediateLock),
    { best: false, warning: 'This browser could not save your arcade run.' });
  assert.deepEqual(keys.map((key) => disk.getItem(key)), before);
  const loaded = loadArcadeHistory(blocked);
  assert.ok(loaded.archiveWarning);
  assert.deepEqual(savedRuns(loaded), runs.slice(0, 30).reverse());

  assert.match((await saveArcadeRun(newest, disk, immediateLock)).warning, /review the new history limit/);
  const recovered = loadArcadeHistory(disk);
  assert.equal(recovered.archiveWarning, '');
  assert.deepEqual([...savedRuns(recovered), ...recovered.pendingRuns], runs.slice().reverse());
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)).runs, runs.slice(0, 1));
});

test('an unreadable game history does not block saves to another game', async () => {
  const disk = storage();
  const wordMixKey = 'trainyobrain.wordmix-arcade.v1';
  disk.setItem(wordMixKey, 'corrupt');
  const newest = run(4, [1000]);
  assert.match((await saveArcadeRun(newest, disk, immediateLock)).warning, /times were saved/);
  const loaded = loadArcadeHistory(disk);
  assert.deepEqual(savedRuns(loaded), [newest]);
  assert.ok(loaded.archiveWarning);
  assert.match((await saveArcadeRun(run(5, [1000], 'wordmix:3'), disk, immediateLock)).warning, /could not save/);
  assert.equal(disk.getItem(wordMixKey), 'corrupt');
  assert.ok((await updateArcadeStars(disk, { id: newest.id, starred: true }, immediateLock)).warning);
  assert.equal(disk.getItem(arcadeStarsKey), null);
});

test('partial saves at capacity preserve displaced runs in a readable archive', async () => {
  const disk = legacyStorage();
  const wordMixKey = 'trainyobrain.wordmix-arcade.v1';
  disk.setItem(wordMixKey, 'corrupt');
  const before = [disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)];
  const newest = run(36, [1000]);
  const blocked = { ...disk, setItem: (key, value) => {
    if (key === arcadeArchiveKey) throw new Error('Blocked archive');
    disk.setItem(key, value);
  } };
  assert.match((await saveArcadeRun(newest, blocked, immediateLock)).warning, /could not save/);
  assert.deepEqual([disk.getItem(arcadeStatsKey), disk.getItem(arcadeArchiveKey)], before);
  assert.match((await saveArcadeRun(newest, disk, immediateLock)).warning, /times were saved/);
  assert.equal(disk.getItem(wordMixKey), 'corrupt');
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)).runs, [...JSON.parse(before[1]).runs, run(6, [6])]);
  assert.deepEqual(savedRuns(loadArcadeHistory(disk)), [newest, ...Array.from({ length: 35 }, (_, i) => run(35 - i, [35 - i]))]);
});