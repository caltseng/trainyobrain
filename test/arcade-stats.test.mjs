import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arcadeStatsKey, bestSavedScore, dayParam, loadArcadeHistory, localDay, missingSavedRuns, neighborDays, parseDayParam, recentRunLimit,
  recordedDays, recordedDayStreak, resetArcadeHistory, saveArcadeRun, savedRuns, summarizeArcadeRuns, usualTime,
} from '../src/arcade-stats.ts';
import { arcadeArchiveKey, picturePickChoicesStatsKey, picturePickStatsKey } from '../src/players.ts';
import { suggestPractice } from '../src/practice-suggestion.ts';

function storage() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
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

test('trims details and usual-time samples without losing old bests or counts', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [300, 500], 'frame:5:count'), disk, immediateLock);
  for (let i = 2; i <= recentRunLimit + 1; i++) await saveArcadeRun(run(i, [2000]), disk, immediateLock);
  const { history } = loadArcadeHistory(disk);
  assert.equal(history.recent.length, recentRunLimit);
  assert.ok(history.recent.every(({ category }) => category === quicksum));
  assert.deepEqual(history.categories['frame:5:count'], {
    count: 1, bestAverage: 400, fastestQuestion: 300, recentAverages: [400],
  });
  assert.equal(history.categories[quicksum].count, recentRunLimit);
  assert.equal(history.categories[quicksum].recentAverages.length, 10);
});

test('summarizes all retained histories once and weights time by recorded questions', async () => {
  const disk = storage();
  await saveArcadeRun(run(1, [1000, 2000, 3000], 'wordmix:3'), disk, immediateLock);
  for (let i = 2; i <= recentRunLimit + 1; i++) {
    await saveArcadeRun(run(i, [1000], i % 2 ? quicksum : 'quicksum:2:20'), disk, immediateLock);
  }
  await saveArcadeRun(run(recentRunLimit + 1, [1000], 'wordmix:3'), disk, immediateLock);
  const { history } = loadArcadeHistory(disk);
  assert.equal(history.recent.length, recentRunLimit + 1);
  assert.equal(history.recent.at(-1).category, 'wordmix:3');
  const totals = summarizeArcadeRuns(history.recent);
  assert.deepEqual(totals.byGame.get('quicksum'), { runs: 30, rounds: 30 });
  assert.deepEqual(totals.byGame.get('wordmix'), { runs: 1, rounds: 3 });
  assert.equal(totals.rounds, 33);
  assert.equal(totals.milliseconds, 36000);
  assert.equal(totals.average, 36000 / 33);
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
    assert.ok(loadArcadeHistory(disk).warning);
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

test('reset clears all arcade totals and bests, preserves unrelated data, and accepts fresh runs', async () => {
  const disk = storage();
  disk.setItem('regular-play', '{"settings":"saved","best":800}');
  for (const [index, category] of ['grid:easy:leftovers', 'frame:5:count', 'bonds:5:20', quicksum].entries()) {
    assert.equal((await saveArcadeRun(run(index + 1, [1000]), disk, immediateLock)).warning, '');
  }
  assert.deepEqual(await resetArcadeHistory(disk, immediateLock), { warning: '' });
  assert.deepEqual(loadArcadeHistory(disk).history, { categories: {}, recent: [] });
  assert.equal(disk.getItem('regular-play'), '{"settings":"saved","best":800}');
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

test('runs trimmed from recent history stay available once for daily pages', async () => {
  const disk = storage();
  const total = recentRunLimit + 5;
  for (let i = 1; i <= total; i++) {
    const saved = { ...run(i, [1000]), firstTries: [true], answers: [[{ prompt: `${i}`, submitted: `${i}` }]] };
    assert.equal((await saveArcadeRun(saved, disk, immediateLock)).warning, '');
  }
  await saveArcadeRun(run(2, [1000]), disk, immediateLock);
  const loaded = loadArcadeHistory(disk);
  assert.equal(loaded.history.recent.length, recentRunLimit, 'older builds still see the same recent window');
  assert.equal(loaded.archived.length, 5);
  const all = savedRuns(loaded);
  assert.equal(all.length, total);
  assert.equal(new Set(all.map(({ id }) => id)).size, total);
  assert.deepEqual(all.at(-1).answers, [[{ prompt: '1', submitted: '1' }]]);
  assert.equal(missingSavedRuns(loaded.history.categories, all), false);
  assert.equal(missingSavedRuns(loaded.history.categories, loaded.history.recent), true);
});

test('archived runs stay player-scoped, reset with stats and hide after an older build resets', async () => {
  const disk = storage();
  for (let i = 1; i <= recentRunLimit + 2; i++) await saveArcadeRun(run(i, [1000]), disk, immediateLock);
  assert.equal(loadArcadeHistory(disk).archived.length, 2);
  const other = storage();
  assert.deepEqual(loadArcadeHistory(other).archived, []);

  const archive = disk.getItem(arcadeArchiveKey);
  disk.setItem(arcadeStatsKey, JSON.stringify({ categories: {}, recent: [] }));
  assert.deepEqual(loadArcadeHistory(disk).archived, [], 'an older build reset leaves the archive but hides it');
  await saveArcadeRun(run(100, [1000]), disk, immediateLock);
  assert.deepEqual(loadArcadeHistory(disk).archived, [], 'new play after that reset does not resurface older runs');
  assert.equal(disk.getItem(arcadeArchiveKey), archive);

  assert.deepEqual(await resetArcadeHistory(disk, immediateLock), { warning: '' });
  assert.deepEqual(JSON.parse(disk.getItem(arcadeArchiveKey)), { runs: [] });
  const untouched = storage();
  await resetArcadeHistory(untouched, immediateLock);
  assert.equal(untouched.getItem(arcadeArchiveKey), null, 'reset creates no archive');
});

test('archive failures keep the new run and warn without discarding unreadable archives', async () => {
  const disk = storage();
  for (let i = 1; i <= recentRunLimit; i++) await saveArcadeRun(run(i, [1000]), disk, immediateLock);
  const full = { getItem: disk.getItem, setItem: (key, value) => {
    if (key === arcadeArchiveKey) throw new DOMException('Quota exceeded', 'QuotaExceededError');
    disk.setItem(key, value);
  } };
  const saved = await saveArcadeRun(run(recentRunLimit + 1, [1000]), full, immediateLock);
  assert.match(saved.warning, /could not be kept for daily stats/);
  assert.equal(loadArcadeHistory(disk).history.recent[0].id, run(recentRunLimit + 1, [1000]).id);

  disk.setItem(arcadeArchiveKey, '{"runs":[{"id":"broken"}]}');
  assert.match((await saveArcadeRun(run(recentRunLimit + 2, [1000]), disk, immediateLock)).warning, /daily stats/);
  assert.equal(disk.getItem(arcadeArchiveKey), '{"runs":[{"id":"broken"}]}');
  const loaded = loadArcadeHistory(disk);
  assert.equal(loaded.warning, '');
  assert.ok(loaded.archiveWarning);
  assert.equal(loaded.history.recent.length, recentRunLimit);
});