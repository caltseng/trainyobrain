import { validArcadeRounds } from './arcade.ts';
import { levels, modes } from './board.ts';
import { isKey, isObject } from './guards.ts';
import { validBondSettings } from './number-bonds.ts';
import { arcadeArchiveKey, arcadeStarsKey, arcadeStatsKey, currentPlayer, fractionStatsKey, picturePickChoicesArchiveKey, picturePickChoicesStarsKey, picturePickChoicesStatsKey, picturePickStatsKey, playerStorage, StatsOwnershipError, statsWriteStorage } from './players.ts';
import { isPicturePickChoices, picturePickArcadeCategory, picturePickCategory } from './picture-pick.ts';
import { addendCounts, validQuicksumMaximum } from './quicksum.ts';
import { frameModes, isFrameMode } from './ten-frame.ts';
import { validWordMixMaximum } from './wordmix.ts';
import { missingNumberCategory } from './missing-number.ts';
import { firstLetterCategory } from './first-letter.ts';
import { arrayArcadeCategory, isArrayMaximum, isRecordedArrayChoiceCount, legacyArrayChoiceCount } from './array-multiply.ts';
import { fractionLevels, isFractionLevel } from './fraction-sprint.ts';

export const gameCatalog = {
  grid: { slug: 'grid-sum', name: 'GridSum' },
  frame: { slug: 'ten-frame', name: 'Ten Frame' },
  bonds: { slug: 'number-bonds', name: 'Number Bonds' },
  quicksum: { slug: 'quicksum', name: 'Quicksum' },
  wordmix: { slug: 'wordmix', name: 'WordMix' },
  missing: { slug: 'missing-number', name: 'Missing Number' },
  firstletter: { slug: 'first-letter', name: 'First Letter' },
  multiply: { slug: 'array-multiply', name: 'Array Multiply' },
  fraction: { slug: 'fraction-sprint', name: 'Fraction Sprint' },
  picturepick: { slug: 'picture-pick', name: 'Picture Pick' },
};
export type GameId = keyof typeof gameCatalog;
export const gameIds = Object.keys(gameCatalog) as GameId[];
export { arcadeStatsKey };
// Older builds reject unrecognized categories in their shared history.
const wordMixStatsKey = 'trainyobrain.wordmix-arcade.v1';
const missingNumberStatsKey = 'trainyobrain.missing-number-arcade.v1';
const firstLetterStatsKey = 'trainyobrain.first-letter-arcade.v1';
const arrayMultiplyStatsKey = 'trainyobrain.array-multiply-arcade.v1';
const arrayMultiplyExtraChoicesStatsKey = 'trainyobrain.array-multiply-choices-arcade.v1';
const arrayMultiplyEightChoicesStatsKey = 'trainyobrain.array-multiply-eight-choices-arcade.v1';
const historyKeys = [arcadeStatsKey, wordMixStatsKey, missingNumberStatsKey, firstLetterStatsKey,
  arrayMultiplyStatsKey, arrayMultiplyExtraChoicesStatsKey, arrayMultiplyEightChoicesStatsKey, fractionStatsKey, picturePickStatsKey,
  picturePickChoicesStatsKey];
const archiveKeys = [arcadeArchiveKey, picturePickChoicesArchiveKey] as const;
const starKeys = [arcadeStarsKey, picturePickChoicesStarsKey] as const;

function runListIndex(category: string) {
  // Older readers reject an entire run list if any category in it is unknown.
  return category.startsWith(`${picturePickCategory}:`) ? 1 : 0;
}

function historyKey(game: GameId, category: string) {
  if (game === 'wordmix') return wordMixStatsKey;
  if (game === 'missing') return missingNumberStatsKey;
  if (game === 'firstletter') return firstLetterStatsKey;
  if (game === 'fraction') return fractionStatsKey;
  if (game === 'picturepick') return category === picturePickCategory ? picturePickStatsKey : picturePickChoicesStatsKey;
  if (game === 'multiply') {
    const choices = category.split(':')[2];
    return choices === undefined ? arrayMultiplyStatsKey
      : choices === '8' ? arrayMultiplyEightChoicesStatsKey : arrayMultiplyExtraChoicesStatsKey;
  }
  return arcadeStatsKey;
}
const legacyKeyLimit = 30;
export const recentRunLimit = 10;
const usualRunLimit = 10;

export interface ArcadeRun {
  id: string;
  date: number;
  category: string;
  times: number[];
  firstTries?: boolean[];
  answers?: AnswerReview[][];
}

export interface AnswerReview {
  prompt: string;
  submitted: string;
  correct?: string;
}

function validReview(value: unknown): value is AnswerReview {
  return isObject(value) && typeof value.prompt === 'string' && typeof value.submitted === 'string'
    && (value.correct === undefined || typeof value.correct === 'string');
}

function validAnswers(value: unknown, rounds: number): value is AnswerReview[][] {
  return Array.isArray(value) && value.length === rounds
    && Array.from(value).every((steps) => Array.isArray(steps) && steps.length >= 1 && steps.length <= 3
      && Array.from(steps).every(validReview));
}

interface CategoryStats {
  count: number;
  bestAverage: number;
  fastestQuestion: number;
  recentAverages: number[];
}

interface ArcadeHistory {
  categories: Record<string, CategoryStats>;
  recent: ArcadeRun[];
}

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
// Resolve the Stats target inside the lock, not while the action is waiting for it.
type StatsWriteTarget = WriteStorage | (() => WriteStorage);

export function describeCategory(category: string): { game: GameId; label: string } | undefined {
  if (category === missingNumberCategory) return { game: 'missing', label: 'Numbers 1 to 10' };
  if (category === firstLetterCategory) return { game: 'firstletter', label: 'Picture to letter' };
  if (category === picturePickCategory) return { game: 'picturepick', label: '4 word choices' };
  const [game, first, second, extra] = category.split(':');
  if (game === 'picturepick') {
    const count = Number(first);
    if (isPicturePickChoices(count) && category === picturePickArcadeCategory(count)) {
      return { game, label: `${count} word choices` };
    }
    return;
  }
  if (game === 'fraction' && second === undefined && isFractionLevel(first)) {
    const { label, hint } = fractionLevels[first];
    return { game, label: `${label} / ${hint}` };
  }
  if (game === 'multiply') {
    const maximum = Number(first);
    const choiceCount = second === undefined ? legacyArrayChoiceCount : Number(second);
    if (isArrayMaximum(maximum) && isRecordedArrayChoiceCount(choiceCount) && category === arrayArcadeCategory({ maximum, choiceCount })) {
      return { game, label: `Max number: ${maximum} / ${choiceCount} choices` };
    }
    return;
  }
  if (game === 'wordmix' && second === undefined) {
    const maximum = Number(first);
    return String(maximum) === first && validWordMixMaximum(maximum) ? { game, label: `Max letters: ${maximum}` } : undefined;
  }

  if (!first || !second || extra !== undefined) return;
  if (game === 'grid' && isKey(first, levels) && isKey(second, modes)) {
    const { label, size } = levels[first];
    return { game, label: `${label} (${size} by ${size}) / ${modes[second]}` };
  }
  const a = Number(first);
  const b = Number(second);
  if (String(a) !== first) return;
  if (game === 'frame' && (a === 5 || a === 10) && isFrameMode(second)) {
    return { game, label: `${a === 5 ? 'Five-frame' : 'Ten-frame'} / ${frameModes[second]}` };
  }
  if (String(b) !== second) return;
  if (game === 'bonds' && validBondSettings({ tiles: a, maximum: b })) {
    return { game, label: `${a} tiles / maximum ${b}` };
  }
  if (game === 'quicksum' && addendCounts.includes(a) && validQuicksumMaximum(b)) {
    return { game, label: `${a} numbers to add / maximum ${b}` };
  }
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= Number.MAX_SAFE_INTEGER;
}

function validRun(value: unknown): value is Omit<ArcadeRun, 'answers'> & { answers?: unknown } {
  return isObject(value) && typeof value.id === 'string' && /^[\da-f]{32}$/.test(value.id)
    && typeof value.date === 'number' && Number.isSafeInteger(value.date) && value.date > 0 && value.date <= 8.64e15
    && typeof value.category === 'string' && describeCategory(value.category) !== undefined
    && Array.isArray(value.times) && validArcadeRounds(value.times.length)
    && value.times.every((time) => validTime(time) && Number.isSafeInteger(time))
    && (value.firstTries === undefined || (Array.isArray(value.firstTries) && value.firstTries.length === value.times.length
      && Array.from(value.firstTries).every((outcome) => typeof outcome === 'boolean')));
}

function validStats(value: unknown): value is CategoryStats {
  return isObject(value) && typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count >= 1
    && validTime(value.bestAverage) && validTime(value.fastestQuestion) && value.fastestQuestion <= value.bestAverage
    && Array.isArray(value.recentAverages) && value.recentAverages.length === Math.min(value.count, usualRunLimit)
    && value.recentAverages.every((time) => validTime(time) && time >= Number(value.bestAverage));
}

function readHistory(storage: ReadStorage, key: string): ArcadeHistory {
  const raw = storage.getItem(key);
  if (raw === null) return { categories: {}, recent: [] };
  const value: unknown = JSON.parse(raw);
  if (isObject(value) && isObject(value.categories)
    && Array.isArray(value.recent) && value.recent.length <= legacyKeyLimit && value.recent.every(validRun)) {
    const categories: ArcadeHistory['categories'] = {};
    for (const [category, stats] of Object.entries(value.categories)) {
      const description = describeCategory(category);
      if (!description || historyKey(description.game, category) !== key || !validStats(stats)) {
        throw new Error('Invalid arcade category');
      }
      categories[category] = stats;
    }
    if (value.recent.every((run) => Object.hasOwn(categories, run.category))
      && new Set(value.recent.map((run) => run.id)).size === value.recent.length) {
      return { categories, recent: value.recent.map(withValidAnswers) };
    }
  }
  throw new Error('Invalid arcade history');
}

function withValidAnswers({ answers, ...run }: Omit<ArcadeRun, 'answers'> & { answers?: unknown }): ArcadeRun {
  return validAnswers(answers, run.times.length) ? { ...run, answers } : run;
}

function readRunList(storage: ReadStorage, key: string): ArcadeRun[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (isObject(value) && Array.isArray(value.runs) && value.runs.every(validRun)) {
    const seen = new Set<string>();
    return value.runs.filter(({ id }) => !seen.has(id) && seen.add(id)).map(withValidAnswers);
  }
  throw new Error(`Invalid arcade run list: ${key}`);
}

// Overflow only counts while the saved category count still covers it. Older builds can reset
// history without clearing either side list, so stars and archive runs share the same allowance.
function visibleOverflow(overflow: readonly ArcadeRun[], history: ArcadeHistory) {
  const ids = new Set(history.recent.map(({ id }) => id));
  const room = new Map<string, number>();
  for (const [category, { count }] of Object.entries(history.categories)) room.set(category, count);
  for (const { category } of history.recent) room.set(category, (room.get(category) ?? 0) - 1);
  return overflow.filter(({ id, category }) => {
    if (ids.has(id)) return false;
    const left = room.get(category) ?? 0;
    room.set(category, left - 1);
    return left > 0;
  });
}

export function averageTime(times: readonly number[]) {
  return times.reduce((total, time) => total + time, 0) / times.length;
}

export function usualTime(averages: readonly number[]) {
  const sorted = [...averages].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function summarizeArcadeRuns(runs: readonly ArcadeRun[]) {
  const byGame = new Map<GameId, { runs: number; rounds: number }>();
  let rounds = 0;
  let milliseconds = 0;
  let fastest = Infinity;
  let firstTry = 0;
  let recorded = 0;
  let scoredRuns = 0;
  for (const run of runs) {
    const description = describeCategory(run.category);
    if (!description) continue;
    const totals = byGame.get(description.game) ?? { runs: 0, rounds: 0 };
    totals.runs++;
    totals.rounds += run.times.length;
    byGame.set(description.game, totals);
    rounds += run.times.length;
    for (const time of run.times) {
      milliseconds += time;
      fastest = Math.min(fastest, time);
    }
    if (run.firstTries) {
      firstTry += countFirstTries(run.firstTries);
      recorded += run.firstTries.length;
      scoredRuns++;
    }
  }
  return { byGame, rounds, milliseconds, average: rounds ? milliseconds / rounds : null,
    fastest: rounds ? fastest : null, firstTry, recorded, scoredRuns };
}

export function countFirstTries(outcomes: readonly boolean[]) {
  return outcomes.filter(Boolean).length;
}

export function localDay(timestamp: number) {
  const date = new Date(timestamp);
  const day = new Date(0);
  day.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  return day.getTime() / 86_400_000;
}

export function recordedDayStreak(runs: readonly ArcadeRun[], now = Date.now()) {
  const days = new Set(runs.map(({ date }) => localDay(date)));
  const today = localDay(now);
  let day = days.has(today) ? today : today - 1;
  let count = 0;
  while (days.has(day--)) count++;
  return count;
}

export function bestSavedScore(runs: readonly ArcadeRun[], category: string) {
  let best: { correct: number; recorded: number } | undefined;
  for (const run of runs) {
    if (run.category !== category || !run.firstTries) continue;
    const correct = countFirstTries(run.firstTries);
    const recorded = run.firstTries.length;
    const comparison = best ? correct * best.recorded - best.correct * recorded : 1;
    if (comparison > 0 || (comparison === 0 && best && recorded > best.recorded)) best = { correct, recorded };
  }
  return best;
}

function uniqueRuns(runs: ArcadeRun[]) {
  const seen = new Set<string>();
  return runs.filter(({ id }) => !seen.has(id) && seen.add(id)).sort((a, b) => b.date - a.date);
}

function retainRuns(runs: ArcadeRun[], stars: ReadonlySet<string>) {
  let unstarred = 0;
  return runs.filter(({ id }) => stars.has(id) || unstarred++ < recentRunLimit);
}

function categoryRecords(runs: readonly ArcadeRun[]) {
  const categories: ArcadeHistory['categories'] = {};
  for (const run of runs.slice().reverse()) {
    const prior = categories[run.category];
    const average = averageTime(run.times);
    categories[run.category] = {
      count: (prior?.count ?? 0) + 1,
      bestAverage: Math.min(prior?.bestAverage ?? Infinity, average),
      fastestQuestion: Math.min(prior?.fastestQuestion ?? Infinity, ...run.times),
      recentAverages: [...(prior?.recentAverages ?? []), average].slice(-usualRunLimit),
    };
  }
  return categories;
}

function readStats(target: ReadStorage) {
  let incomplete = false;
  function read<T>(load: () => T): T | undefined {
    try {
      return load();
    } catch {
      incomplete = true;
      return undefined;
    }
  }
  const byKey = new Map<string, ArcadeHistory>();
  for (const key of historyKeys) {
    const value = read(() => readHistory(target, key));
    if (value) byKey.set(key, value);
  }
  const histories = [...byKey.values()];
  const history = {
    categories: Object.assign({}, ...histories.map(({ categories }) => categories)),
    recent: uniqueRuns(histories.flatMap(({ recent }) => recent)),
  };
  const savedStars = starKeys.flatMap((key) => read(() => readRunList(target, key)) ?? []);
  const archives = archiveKeys.map((key) => read(() => readRunList(target, key)));
  const overflow = visibleOverflow(uniqueRuns([...savedStars, ...archives.flatMap((archive) => archive ?? [])]), history);
  const supported = new Set([...history.recent, ...overflow].map(({ id }) => id));
  const stars = savedStars.filter(({ id, category }) => {
    if (supported.has(id)) return true;
    // Unreadable history is not evidence of a reset. Keep its readable stars in the partial view.
    const description = describeCategory(category);
    return description !== undefined && !byKey.has(historyKey(description.game, category));
  });
  return { history, stars, archives, byKey, incomplete, runs: uniqueRuns([...stars, ...history.recent, ...overflow]) };
}

export function loadArcadeHistory(storage?: ReadStorage) {
  try {
    const target = storage ?? playerStorage();
    const { history, stars, runs, incomplete } = readStats(target);
    const starred = new Set(stars.map(({ id }) => id));
    if (incomplete) {
      return { history: { categories: { ...categoryRecords(runs), ...history.categories }, recent: runs }, archived: [], starred,
        pendingRuns: [], trimCount: 0, incomplete,
        archiveWarning: 'Some saved runs could not be loaded. Saved history was not changed.', warning: '' };
    }
    const kept = retainRuns(runs, starred);
    const keptIds = new Set(kept.map(({ id }) => id));
    const pendingRuns = runs.filter(({ id }) => !keptIds.has(id));
    return { history: { categories: categoryRecords(kept), recent: kept }, archived: [],
      starred, pendingRuns, trimCount: pendingRuns.length, incomplete: missingSavedRuns(history.categories, kept),
      archiveWarning: '', warning: '' };
  } catch {
    return { history: null, archived: [], starred: new Set<string>(), pendingRuns: [], trimCount: 0, incomplete: false,
      archiveWarning: '', warning: 'Arcade stats are unavailable in this browser.' };
  }
}

// Recent and archived runs together, newest first.
export function savedRuns({ history, archived }: Pick<ReturnType<typeof loadArcadeHistory>, 'history' | 'archived'>) {
  return history ? [...history.recent, ...archived].sort((a, b) => b.date - a.date) : [];
}

// Whether saved counts include runs that are no longer kept in any history, so day pages can be incomplete.
export function missingSavedRuns(categories: Readonly<Record<string, { count: number }>>, runs: readonly ArcadeRun[]) {
  const kept = new Map<string, number>();
  for (const { category } of runs) kept.set(category, (kept.get(category) ?? 0) + 1);
  return Object.entries(categories).some(([category, { count }]) => count > (kept.get(category) ?? 0));
}

const dayMs = 86_400_000;

// `localDay` numbers each local calendar day; its ISO form is the `day` parameter of a Stats URL.
export function dayParam(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

export function parseDayParam(value: string | null) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const time = Date.UTC(year, month - 1, date);
  return dayParam(time / dayMs) === value ? time / dayMs : null;
}

export function recordedDays(runs: readonly ArcadeRun[]) {
  return [...new Set(runs.map(({ date }) => localDay(date)))].sort((a, b) => a - b);
}

export function neighborDays(days: readonly number[], day: number) {
  return { previous: days.filter((candidate) => candidate < day).at(-1), next: days.find((candidate) => candidate > day) };
}

function writeStats(target: WriteStorage, values: Map<string, string>) {
  const changes = [...values].map(([key, value]) => ({ key, value, old: target.getItem(key) }))
    .filter(({ value, old }) => value !== old)
    .sort((a, b) => (a.value.length - (a.old?.length ?? -a.key.length))
      - (b.value.length - (b.old?.length ?? -b.key.length)));
  const applied: typeof changes = [];
  try {
    for (const change of changes) {
      target.setItem(change.key, change.value);
      applied.push(change);
    }
  } catch (error) {
    // Undo growth before restoring larger old values, so quota failures can be rolled back.
    const failures = [];
    for (const { key, old } of applied.reverse()) {
      try {
        if (old === null) target.removeItem(key);
        else target.setItem(key, old);
      } catch (failure) {
        failures.push(failure);
      }
    }
    if (failures.length) {
      console.error('Could not restore previous arcade storage', new AggregateError([error, ...failures]));
    }
    throw error;
  }
}

function writeRetained(target: WriteStorage, runs: ArcadeRun[], starred: ReadonlySet<string>) {
  const values = new Map<string, string>();
  const groups = new Map<string, ArcadeRun[]>();
  for (const run of runs) {
    const description = describeCategory(run.category);
    if (!description) throw new Error('Invalid arcade category');
    const key = historyKey(description.game, run.category);
    const group = groups.get(key) ?? [];
    group.push(run);
    groups.set(key, group);
  }
  const overflow: ArcadeRun[] = [];
  for (const key of historyKeys) {
    const group = groups.get(key) ?? [];
    if (group.length || target.getItem(key) !== null) {
      values.set(key, JSON.stringify({ categories: categoryRecords(group), recent: group.slice(0, legacyKeyLimit) }));
      overflow.push(...group.slice(legacyKeyLimit));
    }
  }
  const stars = runs.filter(({ id }) => starred.has(id));
  for (const [keys, list] of [[archiveKeys, overflow], [starKeys, stars]] as const) {
    keys.forEach((key, index) => {
      const runsForKey = list.filter(({ category }) => runListIndex(category) === index);
      if (runsForKey.length || target.getItem(key) !== null) {
        values.set(key, JSON.stringify({ runs: runsForKey }));
      }
    });
  }
  writeStats(target, values);
}

export async function updateArcadeStars(
  storage: StatsWriteTarget,
  update: { reviewedIds: readonly string[] } | { id: string; starred: boolean; reviewedIds?: readonly string[] },
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  try {
    if (!locks) throw new Error('Arcade storage locking is unavailable');
    return await locks.request(arcadeStatsKey, { signal: AbortSignal.timeout(2000) }, () => {
      const target = typeof storage === 'function' ? storage() : storage;
      const { runs, stars, incomplete } = readStats(target);
      if (incomplete) throw new Error('Cannot update incomplete arcade history');
      const starred = new Set(stars.map(({ id }) => id));
      const before = new Set(retainRuns(runs, starred).map(({ id }) => id));
      if ('id' in update) {
        if (!runs.some(({ id }) => id === update.id)) {
          if (update.reviewedIds) return { review: [], warning: '' };
          throw new Error('This run is no longer saved');
        }
        if (update.starred) starred.add(update.id);
        else starred.delete(update.id);
      }
      const retained = new Set(retainRuns(runs, starred).map(({ id }) => id));
      // A star change must leave pre-existing migration candidates for the separate history review.
      const dropped = runs.filter(({ id }) => !retained.has(id) && (!('id' in update) || before.has(id)));
      const reviewed = new Set(update.reviewedIds);
      if (reviewed.size !== dropped.length || dropped.some(({ id }) => !reviewed.has(id))) {
        return { review: dropped, warning: '' };
      }
      writeRetained(target, runs.filter(({ id }) => !reviewed.has(id)), starred);
      return { review: null, warning: '' };
    });
  } catch (error) {
    return { review: null, warning: error instanceof StatsOwnershipError
      ? error.message : 'This browser could not update your saved arcade runs. Please try again.' };
  }
}

export async function resetArcadeHistory(
  storage?: StatsWriteTarget,
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  try {
    if (!locks) throw new Error('Arcade storage locking is unavailable');
    const player = storage === undefined ? currentPlayer() : null;
    return await locks.request(arcadeStatsKey, { signal: AbortSignal.timeout(2000) }, () => {
      const target = typeof storage === 'function' ? storage() : storage ?? statsWriteStorage(player);
      const values = new Map([[arcadeStatsKey, JSON.stringify({ categories: {}, recent: [] })]]);
      for (const key of historyKeys.slice(1)) {
        if (target.getItem(key) !== null) {
          values.set(key, JSON.stringify({ categories: {}, recent: [] }));
        }
      }
      for (const key of [...archiveKeys, ...starKeys]) {
        if (target.getItem(key) !== null) {
          values.set(key, JSON.stringify({ runs: [] }));
        }
      }
      writeStats(target, values);
      return { warning: '' };
    });
  } catch (error) {
    return { warning: error instanceof StatsOwnershipError
      ? error.message : 'This browser could not reset your arcade stats. Please try again.' };
  }
}

export async function saveArcadeRun(
  run: ArcadeRun,
  storage?: WriteStorage,
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  try {
    if (!validRun(run)) throw new Error('Invalid arcade run');
    const { answers, ...timedRun } = run;
    const reviewMissing = answers !== undefined && !validAnswers(answers, run.times.length);
    if (!locks) throw new Error('Arcade storage locking is unavailable');
    const target = storage ?? playerStorage();
    return await locks.request(arcadeStatsKey, { signal: AbortSignal.timeout(2000) }, () => {
      const { incomplete, runs, stars, archives, byKey } = readStats(target);
      if (runs.some(({ id }) => id === run.id)) return { best: false, warning: '' };
      if (incomplete) {
        const description = describeCategory(run.category);
        if (!description) throw new Error('Invalid arcade category');
        const key = historyKey(description.game, run.category);
        const current = byKey.get(key);
        if (!current) throw new Error('Cannot save over unreadable arcade history');
        const { recent, categories } = current;
        const previous = categories[run.category];
        const average = averageTime(run.times);
        categories[run.category] = {
          count: (previous?.count ?? 0) + 1,
          bestAverage: Math.min(previous?.bestAverage ?? Infinity, average),
          fastestQuestion: Math.min(previous?.fastestQuestion ?? Infinity, ...run.times),
          recentAverages: [...(previous?.recentAverages ?? []), average].slice(-usualRunLimit),
        };
        const next = uniqueRuns([reviewMissing ? timedRun : run, ...recent]);
        const overflow = next.slice(legacyKeyLimit);
        const values = new Map([[key, JSON.stringify({ categories, recent: next.slice(0, legacyKeyLimit) })]]);
        const archiveIndex = runListIndex(run.category);
        const archive = archives[archiveIndex];
        const savedIds = new Set([...(archive ?? []), ...stars].map(({ id }) => id));
        const displaced = overflow.filter(({ id }) => !savedIds.has(id));
        if (!archive && displaced.some(({ id }) => id === run.id)) throw new Error('Cannot archive this older arcade run');
        if (archive && displaced.length) {
          values.set(archiveKeys[archiveIndex], JSON.stringify({ runs: [...archive, ...displaced] }));
        }
        writeStats(target, values);
        return { best: previous !== undefined && average < previous.bestAverage,
          warning: `Arcade times were saved, but older history could not be updated.${!archive && displaced.length
            ? ' The oldest run in this history was replaced.' : ''}${reviewMissing ? ' Answer review is unavailable for this run.' : ''}` };
      }
      const starred = new Set(stars.map(({ id }) => id));
      const retainedBefore = retainRuns(runs, starred);
      const previous = categoryRecords(retainedBefore)[run.category];
      const average = averageTime(run.times);
      const next = uniqueRuns([reviewMissing ? timedRun : run, ...runs]);
      const pendingMigration = retainedBefore.length < runs.length;
      // Don't delete legacy history before the player has seen the migration notice.
      const kept = pendingMigration ? next : retainRuns(next, starred);
      if (!kept.some(({ id }) => id === run.id)) throw new Error('This run is outside recent history');
      writeRetained(target, kept, starred);
      const notices = [];
      if (pendingMigration) notices.push('Open Stats to review the new history limit and update older saved runs.');
      if (reviewMissing) notices.push('Arcade times were saved, but answer review is unavailable for this run.');
      return { best: previous !== undefined && average < previous.bestAverage, warning: notices.join(' ') };
    });
  } catch {
    return { best: false, warning: 'This browser could not save your arcade run.' };
  }
}
