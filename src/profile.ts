import { levels, modes, type Level, type Mode } from './board.ts';
import { isKey, isObject } from './guards.ts';
import { arcadeStatsKey, playerStorage, verifiedPlayerStorage } from './players.ts';
import { withFreshStorage } from './storage-fence.ts';
import { cannotLoad, cannotSave } from './storage-warnings.ts';
import { keepBest, type BestTimes } from './timing.ts';

const key = 'trainyobrain.make-10.v1';
const pendingWrites = new Set<Promise<string>>();
const writeCollectors = new Set<Set<Promise<string>>>();

function confirmPendingWrites(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

export function trackPlayerDataWrite(write: Promise<string>) {
  if (!pendingWrites.size) window.addEventListener('beforeunload', confirmPendingWrites);
  pendingWrites.add(write);
  for (const writes of writeCollectors) writes.add(write);
  const settled = () => {
    pendingWrites.delete(write);
    if (!pendingWrites.size) window.removeEventListener('beforeunload', confirmPendingWrites);
  };
  void write.then(settled, settled);
}

export function collectPlayerDataWrites() {
  const writes = new Set(pendingWrites);
  writeCollectors.add(writes);
  return { writes, stop: () => writeCollectors.delete(writes) };
}

export async function withPlayerDataWrite<T>(write: () => T): Promise<T | undefined> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    // Claims and removals use this same lock; a writer must recheck ownership after waiting.
    return await locks.request(arcadeStatsKey, { signal: controller.signal }, () => withFreshStorage(write));
  } catch (error) {
    if (!controller.signal.aborted || error !== controller.signal.reason) {
      console.warn('Could not save player data.', error);
    }
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}
const splits = ['board', 'leftovers', 'total'] as const;
type Split = (typeof splits)[number];

export interface Preferences {
  level: Level;
  mode: Mode;
  timed: boolean;
  sound: boolean;
  soundChosen?: true;
}

export const initialPreferences: Preferences = { level: 'easy', mode: 'leftovers', timed: false, sound: true };

export interface Records {
  boards: number;
  groups: number;
  best: BestTimes;
}

export const initialRecords: Records = { boards: 0, groups: 0, best: {} };

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function timeCategory(prefs: Pick<Preferences, 'level' | 'mode'>, split: Split) {
  return `${prefs.level}:${prefs.mode}:${split}`;
}

export function readProfile(storage?: Pick<Storage, 'getItem'>) {
  try {
    const raw = (storage ?? playerStorage()).getItem(key);
    if (raw === null) return { preferences: initialPreferences, records: initialRecords, warning: '' };
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || !isObject(data.preferences) || !isObject(data.records)) {
      throw new Error('Invalid saved profile');
    }
    const { level, mode, timed, sound, soundChosen } = data.preferences;
    const { boards, groups, best } = data.records;
    if (
      !isKey(level, levels) ||
      !isKey(mode, modes) ||
      typeof timed !== 'boolean' ||
      (sound !== undefined && typeof sound !== 'boolean') ||
      (soundChosen !== undefined && (soundChosen !== true || typeof sound !== 'boolean')) ||
      !isCount(boards) ||
      !isCount(groups) ||
      !isObject(best)
    ) {
      throw new Error('Invalid saved preferences or records');
    }
    const times: Record<string, number> = {};
    for (const [field, time] of Object.entries(best)) {
      const [level, mode, split] = field.split(':');
      if (
        isKey(level, levels) &&
        isKey(mode, modes) &&
        splits.some((value) => value === split) &&
        isCount(time) &&
        time > 0
      )
        times[field] = time;
    }
    // Older saves wrote the previous default even when the player never used the switch.
    const soundPreference: Pick<Preferences, 'sound' | 'soundChosen'> = soundChosen === true && typeof sound === 'boolean'
      ? { sound, soundChosen }
      : { sound: initialPreferences.sound };
    return { preferences: { level, mode, timed, ...soundPreference }, records: { boards, groups, best: times }, warning: '' };
  } catch {
    return {
      preferences: initialPreferences,
      records: initialRecords,
      warning: cannotLoad,
    };
  }
}

function saveProfile(preferences: Preferences, records: Records, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? playerStorage()).setItem(key, JSON.stringify({ preferences, records }));
    return true;
  } catch {
    return false;
  }
}

export type BoardSettings = Pick<Preferences, 'level' | 'mode' | 'timed'>;

type BoardSave =
  | { status: 'saved' | 'failed'; previous: Records; records: Records }
  | { status: 'unreadable'; warning: string };

// Board saves own only the board settings and records; the sound choice is merged from the latest save,
// and an unreadable save is left untouched rather than replaced with fallback records.
export function saveBoardProfile(
  changes: Partial<BoardSettings>,
  updateRecords: (latest: Records) => Records = (latest) => latest,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): BoardSave {
  const saved = readProfile(storage);
  if (saved.warning) return { status: 'unreadable', warning: saved.warning };
  const { level = saved.preferences.level, mode = saved.preferences.mode, timed = saved.preferences.timed } = changes;
  const records = updateRecords(saved.records);
  const written = saveProfile({ ...saved.preferences, level, mode, timed }, records, storage);
  return { status: written ? 'saved' : 'failed', previous: saved.records, records };
}

export async function saveSoundPreference(sound: boolean, storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const boundStorage = storage ?? verifiedPlayerStorage();
  const result = await withPlayerDataWrite(() => {
    const saved = readProfile(boundStorage);
    if (saved.warning) return `${saved.warning} The sound setting was not saved.`;
    return saveProfile({ ...saved.preferences, sound, soundChosen: true }, saved.records, boundStorage)
      ? ''
      : cannotSave;
  });
  return result ?? cannotSave;
}

export function recordBoard(records: Records, preferences: BoardSettings, groups: number, elapsed: number): Records {
  return {
    boards: records.boards + 1,
    groups: records.groups + groups,
    best: keepBest(records.best, timeCategory(preferences, 'board'), elapsed),
  };
}

export function recordAnswer(
  records: Records,
  preferences: BoardSettings,
  split: 'leftovers' | 'total',
  elapsed: number,
) {
  return { ...records, best: keepBest(records.best, timeCategory(preferences, split), elapsed) };
}
