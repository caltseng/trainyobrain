import { validArcadeRounds } from './arcade.ts';
import { levels, modes } from './board.ts';
import { validBondSettings } from './number-bonds.ts';
import { playerStorage } from './players.ts';
import { addendCounts, largestMaximum } from './quicksum.ts';
import { frameModes, isFrameMode } from './ten-frame.ts';
import { validWordMixMaximum } from './wordmix.ts';

export const gameNames = { grid: 'GridSum', frame: 'Ten Frame', bonds: 'Number Bonds', quicksum: 'Quicksum', wordmix: 'WordMix' };
export type GameId = keyof typeof gameNames;
export const gameIds = Object.keys(gameNames) as GameId[];
export const arcadeStatsKey = 'trainyobrain.arcade-stats.v1';
// Older builds reject unrecognized categories in their shared history.
const wordMixStatsKey = 'trainyobrain.wordmix-arcade.v1';
export const recentRunLimit = 30;
const usualRunLimit = 10;

export interface ArcadeRun {
  id: string;
  date: number;
  category: string;
  times: number[];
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
type WriteStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function describeCategory(category: string): { game: GameId; label: string } | undefined {
  const [game, first, second, extra] = category.split(':');
  if (game === 'wordmix' && second === undefined) {
    const maximum = Number(first);
    return String(maximum) === first && validWordMixMaximum(maximum) ? { game, label: `Max letters: ${maximum}` } : undefined;
  }
  if (!first || !second || extra !== undefined) return;
  if (game === 'grid' && hasKey(levels, first) && hasKey(modes, second)) {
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
  if (game === 'quicksum' && addendCounts.includes(a) && Number.isInteger(b) && b >= 1 && b <= largestMaximum) {
    return { game, label: `${a} numbers to add / maximum ${b}` };
  }
}

function hasKey<T extends object>(object: T, key: string): key is keyof T & string {
  return Object.hasOwn(object, key);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= Number.MAX_SAFE_INTEGER;
}

function validRun(value: unknown): value is ArcadeRun {
  return isObject(value) && typeof value.id === 'string' && /^[\da-f]{32}$/.test(value.id)
    && typeof value.date === 'number' && Number.isSafeInteger(value.date) && value.date > 0 && value.date <= 8.64e15
    && typeof value.category === 'string' && describeCategory(value.category) !== undefined
    && Array.isArray(value.times) && validArcadeRounds(value.times.length)
    && value.times.every((time) => validTime(time) && Number.isSafeInteger(time));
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
    && Array.isArray(value.recent) && value.recent.length <= recentRunLimit && value.recent.every(validRun)) {
    const categories: ArcadeHistory['categories'] = {};
    for (const [category, stats] of Object.entries(value.categories)) {
      const description = describeCategory(category);
      if (!description || (description.game === 'wordmix') !== (key === wordMixStatsKey) || !validStats(stats)) {
        throw new Error('Invalid arcade category');
      }
      categories[category] = stats;
    }
    if (value.recent.every((run) => Object.hasOwn(categories, run.category))
      && new Set(value.recent.map((run) => run.id)).size === value.recent.length) {
      return { categories, recent: value.recent };
    }
  }
  throw new Error('Invalid arcade history');
}

export function averageTime(times: readonly number[]) {
  return times.reduce((total, time) => total + time, 0) / times.length;
}

export function usualTime(averages: readonly number[]) {
  const sorted = [...averages].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function loadArcadeHistory(storage?: ReadStorage) {
  try {
    const target = storage ?? playerStorage();
    const original = readHistory(target, arcadeStatsKey);
    const wordMix = readHistory(target, wordMixStatsKey);
    const history = {
      categories: { ...original.categories, ...wordMix.categories },
      recent: wordMix.recent.length
        ? [...original.recent, ...wordMix.recent].sort((a, b) => b.date - a.date).slice(0, recentRunLimit)
        : original.recent,
    };
    return { history, warning: '' };
  } catch {
    return { history: null, warning: 'Arcade stats are unavailable in this browser.' };
  }
}

export async function resetArcadeHistory(
  storage?: WriteStorage,
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  try {
    if (!locks) throw new Error('Arcade storage locking is unavailable');
    const target = storage ?? playerStorage();
    return await locks.request(arcadeStatsKey, { signal: AbortSignal.timeout(2000) }, () => {
      const empty = JSON.stringify({ categories: {}, recent: [] });
      target.setItem(arcadeStatsKey, empty);
      if (target.getItem(wordMixStatsKey) !== null) target.setItem(wordMixStatsKey, empty);
      return { warning: '' };
    });
  } catch {
    return { warning: 'This browser could not reset your arcade stats. Please try again.' };
  }
}

export async function saveArcadeRun(
  run: ArcadeRun,
  storage?: WriteStorage,
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  try {
    if (!validRun(run)) throw new Error('Invalid arcade run');
    const key = run.category.startsWith('wordmix:') ? wordMixStatsKey : arcadeStatsKey;
    if (!locks) throw new Error('Arcade storage locking is unavailable');
    const target = storage ?? playerStorage();
    return await locks.request(arcadeStatsKey, { signal: AbortSignal.timeout(2000) }, () => {
      const { categories, recent } = readHistory(target, key);
      if (recent.some(({ id }) => id === run.id)) return { best: false, warning: '' };

      const previous = categories[run.category];
      const average = averageTime(run.times);
      categories[run.category] = {
        count: (previous?.count ?? 0) + 1,
        bestAverage: Math.min(previous?.bestAverage ?? average, average),
        fastestQuestion: Math.min(previous?.fastestQuestion ?? Infinity, ...run.times),
        recentAverages: [...(previous?.recentAverages ?? []), average].slice(-usualRunLimit),
      };
      target.setItem(key, JSON.stringify({ categories, recent: [run, ...recent].slice(0, recentRunLimit) }));
      return { best: previous !== undefined && average < previous.bestAverage, warning: '' };
    });
  } catch {
    return { best: false, warning: 'This browser could not save your arcade run.' };
  }
}
