import { keepBest, timeSince, type BestTimes } from './timing.ts';

const key = 'trainyobrain.ten-frame.v1';
export const choices = Array.from({ length: 11 }, (_, count) => count);
export const layouts = { mixed: 'Mixed', rows: 'In order', scattered: 'Scattered' } as const;
export type Layout = keyof typeof layouts;
type Pattern = Exclude<Layout, 'mixed'>;

export interface Frame {
  count: number;
  pattern: Pattern;
  cells: readonly boolean[];
}

export function generateFrame(layout: Layout, previous?: number, random = Math.random): Frame {
  let count = Math.floor(random() * (previous === undefined ? 11 : 10));
  if (previous !== undefined && count >= previous) count++;
  const cells = Array.from({ length: 10 }, (_, index) => index < count);
  if (!count || count === 10 || layout === 'rows' || (layout === 'mixed' && random() < 0.5)) {
    return { count, pattern: 'rows', cells };
  }
  for (let index = cells.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [cells[index], cells[swap]] = [cells[swap], cells[index]];
  }
  if (cells.slice(0, count).every(Boolean)) {
    // A shuffled frame should look different from the standard fill.
    cells[count - 1] = false;
    cells[count] = true;
  }
  return { count, pattern: 'scattered', cells };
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
  if (guess !== frame.count) return { correct: false };
  const elapsed = timeSince(started, now);
  return { correct: true, elapsed, missing: 10 - frame.count, firstTry, quick: firstTry && elapsed < 3000 };
}

export function recordFrameAnswer(best: BestTimes, frame: Frame, answer: ReturnType<typeof checkFrameAnswer>) {
  return answer.correct && answer.firstTry ? keepBest(best, frame.pattern, answer.elapsed) : best;
}

interface FrameProfile {
  layout: Layout;
  best: BestTimes;
}

const initialProfile: FrameProfile = { layout: 'mixed', best: {} };

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isLayout(value: unknown): value is Layout {
  return typeof value === 'string' && Object.hasOwn(layouts, value);
}

export function readFrameProfile(storage?: Pick<Storage, 'getItem'>) {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    if (raw === null) return { ...initialProfile, warning: '' };
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || !isLayout(data.layout) || !isObject(data.best)) {
      throw new Error('Invalid saved ten-frame profile');
    }
    const best: Record<string, number> = {};
    for (const pattern of ['rows', 'scattered']) {
      const time = data.best[pattern];
      if (time === undefined) continue;
      if (typeof time !== 'number' || !Number.isSafeInteger(time) || time < 1) {
        throw new Error('Invalid saved ten-frame time');
      }
      best[pattern] = time;
    }
    return { layout: data.layout, best, warning: '' };
  } catch {
    return { ...initialProfile, warning: 'Saved progress could not be loaded.' };
  }
}

export function saveFrameProfile(profile: FrameProfile, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? window.localStorage).setItem(key, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
