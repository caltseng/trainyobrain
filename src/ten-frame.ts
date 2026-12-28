import { isObject } from './guards.ts';
import { playerStorage } from './players.ts';
import { cannotLoad } from './storage-warnings.ts';
import { keepBest, timeSince, type BestTimes } from './timing.ts';

const key = 'trainyobrain.ten-frame.v1';
export const choices = Array.from({ length: 10 }, (_, index) => index + 1);
export const frameModes = { count: 'Count dots', missing: 'Missing from frame' } as const;
export type FrameMode = keyof typeof frameModes;
export type FrameSize = 5 | 10;

export interface Frame {
  count: number;
  mode: FrameMode;
  size: FrameSize;
  cells: readonly boolean[];
}

export function generateFrame(mode: FrameMode, size: FrameSize = 10, previous?: number, random = Math.random): Frame {
  const minimum = mode === 'missing' ? 0 : 1;
  let count = minimum + Math.floor(random() * (previous === undefined ? size : size - 1));
  if (previous !== undefined && count >= previous) count++;
  const cells = Array.from({ length: size }, (_, index) => index < count);
  return { count, mode, size, cells };
}

export function frameAnswer(frame: Frame) {
  return frame.mode === 'missing' ? frame.size - frame.count : frame.count;
}

export interface CorrectAnswer {
  correct: true;
  elapsed: number;
  missing: number;
  firstTry: boolean;
  quick: boolean;
}

export function checkFrameAnswer(
  frame: Frame,
  guess: number,
  started: number,
  firstTry: boolean,
  now = performance.now(),
): CorrectAnswer | { correct: false } {
  if (guess !== frameAnswer(frame)) return { correct: false };
  const elapsed = timeSince(started, now);
  return { correct: true, elapsed, missing: frame.size - frame.count, firstTry, quick: firstTry && elapsed < 3000 };
}

export function recordFrameAnswer(best: BestTimes, frame: Frame, answer: ReturnType<typeof checkFrameAnswer>) {
  return answer.correct && answer.firstTry ? keepBest(best, `${frame.size}:${frame.mode}`, answer.elapsed) : best;
}

interface FrameProfile {
  mode: FrameMode;
  size: FrameSize;
  best: BestTimes;
}

export const initialFrameSettings: Pick<FrameProfile, 'mode' | 'size'> = { mode: 'count', size: 10 };
const initialProfile: FrameProfile = { ...initialFrameSettings, best: {} };

export function isFrameMode(value: unknown): value is FrameMode {
  return typeof value === 'string' && Object.hasOwn(frameModes, value);
}

export function readFrameProfile(storage?: Pick<Storage, 'getItem'>): FrameProfile & { warning: string } {
  try {
    const raw = (storage ?? playerStorage()).getItem(key);
    if (raw === null) return { ...initialProfile, warning: '' };
    const data: unknown = JSON.parse(raw);
    if (
      !isObject(data) ||
      !isObject(data.best) ||
      (data.size !== undefined && data.size !== 5 && data.size !== 10) ||
      !(
        isFrameMode(data.mode) ||
        (data.mode === undefined && ['mixed', 'rows', 'scattered'].includes(String(data.layout)))
      )
    ) {
      throw new Error('Invalid saved ten-frame profile');
    }
    const best: Record<string, number> = {};
    for (const pattern of ['5:count', '5:missing', '10:count', '10:missing', 'rows', 'scattered']) {
      const time = data.best[pattern];
      if (time === undefined) continue;
      if (typeof time !== 'number' || !Number.isSafeInteger(time) || time < 1) {
        throw new Error('Invalid saved ten-frame time');
      }
      best[pattern] = time;
    }
    if (best['10:count'] === undefined && best.rows !== undefined) best['10:count'] = best.rows;
    return {
      mode: isFrameMode(data.mode) ? data.mode : 'count',
      size: data.size === 5 ? 5 : 10,
      best,
      warning: '',
    };
  } catch {
    return { ...initialProfile, warning: cannotLoad };
  }
}

export function saveFrameProfile(profile: FrameProfile, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? playerStorage()).setItem(key, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

type FrameSave =
  | { status: 'saved' | 'failed'; previous: BestTimes; profile: FrameProfile }
  | { status: 'unreadable'; warning: string };

// Settings and best times are merged into the latest save; an unreadable save is left untouched
// rather than replaced with fallback records.
export function updateFrameProfile(
  changes: Partial<Pick<FrameProfile, 'mode' | 'size'>>,
  updateBest: (latest: BestTimes) => BestTimes = (latest) => latest,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): FrameSave {
  const saved = readFrameProfile(storage);
  if (saved.warning) return { status: 'unreadable', warning: saved.warning };
  const { mode = saved.mode, size = saved.size } = changes;
  const profile = { mode, size, best: updateBest(saved.best) };
  return { status: saveFrameProfile(profile, storage) ? 'saved' : 'failed', previous: saved.best, profile };
}
