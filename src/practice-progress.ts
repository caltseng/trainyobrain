import { withPlayerDataWrite } from './profile.ts';
import { cannotSave } from './storage-warnings.ts';
import { keepBest, type BestTimes } from './timing.ts';

type SaveStatus = { status: 'saved' | 'failed' } | { status: 'unreadable'; warning: string };

export function mergeBestTimes(latest: BestTimes, pending: BestTimes) {
  for (const [category, time] of Object.entries(pending)) latest = keepBest(latest, category, time);
  return latest;
}

export function createPracticeProgress<T>(
  empty: T,
  initialDisplayed: T,
  merge: (latest: T, pending: T) => T,
  save: (update: (latest: T) => T) => SaveStatus,
) {
  // Keep only this game's unsaved progress, never a copy of another tab's records.
  let pending = empty;
  let displayed = initialDisplayed;
  let queue = Promise.resolve();
  function persist(update: (records: T) => T, canSave: boolean) {
    const next = update(pending);
    if (!canSave) {
      pending = next;
      return { previous: displayed, records: update(displayed), warning: cannotSave };
    }
    let previous = displayed;
    let records = displayed;
    const result = save((latest) => {
      previous = merge(latest, pending);
      records = merge(latest, next);
      return records;
    });
    pending = result.status === 'saved' ? empty : next;
    if (result.status === 'unreadable') return { previous, records: update(displayed), warning: result.warning };
    return { previous, records, warning: result.status === 'failed' ? cannotSave : '' };
  }
  return (update: (records: T) => T) => {
    const result = queue.then(async () => {
      const saved = await withPlayerDataWrite(() => persist(update, true)) ?? persist(update, false);
      displayed = saved.records;
      return saved;
    });
    queue = result.then(() => {});
    return result;
  };
}
