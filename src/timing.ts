export type BestTimes = Readonly<Record<string, number>>;

export const advanceDelay = 900;

export function preventRepeatActivation(event: Pick<KeyboardEvent, 'key' | 'repeat' | 'preventDefault'>) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

export function timeSince(start: number, now: number = performance.now()) {
  return Math.max(1, Math.round(now - start));
}

export function keepBest(times: BestTimes, category: string, milliseconds: number): BestTimes {
  return Object.hasOwn(times, category) && times[category] <= milliseconds
    ? times
    : { ...times, [category]: milliseconds };
}

// A personal best beats an earlier saved time; a first time quietly sets the mark.
export function beatsBest(times: BestTimes, category: string, milliseconds: number) {
  return Object.hasOwn(times, category) && milliseconds < times[category];
}

export function clock(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function secondsLabel(milliseconds: number) {
  return `${(milliseconds / 1000).toFixed(1)}s`;
}
