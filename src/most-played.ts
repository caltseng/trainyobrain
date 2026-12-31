import { gameIds, type GameId } from './arcade-stats.ts';
import { gradeSuggestions, type Grade } from './grades.ts';
import { isObject } from './guards.ts';
import { arrayMultiplyPlayHistoryKey, firstLetterPlayHistoryKey, fractionPlayHistoryKey, mostPlayedFlightKey, picturePickPlayHistoryKey, playerStorage, playHistoryKey, verifiedPlayerStorage } from './players.ts';

type ProfileStorage = ReturnType<typeof playerStorage>;
type Session = { game: GameId; date: number };
const windowMs = 28 * 24 * 60 * 60 * 1000;
const historyKeys = [playHistoryKey, firstLetterPlayHistoryKey, arrayMultiplyPlayHistoryKey, fractionPlayHistoryKey, picturePickPlayHistoryKey] as const;
export const historyWarning = 'Recent plays could not be loaded or saved.';
export const flightWarning = 'Feature flights could not be loaded or saved.';

export function readMostPlayedFlight(storage = playerStorage(), defaultEnabled = true) {
  const saved = storage.getItem(mostPlayedFlightKey);
  if (saved === null) return defaultEnabled;
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  throw new Error('Invalid Most played setting');
}

export function saveMostPlayedFlight(enabled: boolean, storage = verifiedPlayerStorage()) {
  storage.setItem(mostPlayedFlightKey, enabled ? 'on' : 'off');
}

function isHistoryEntry(value: unknown): value is { game: string; date: number } {
  return isObject(value) && typeof value.game === 'string' && value.game.length > 0
    && typeof value.date === 'number' && Number.isSafeInteger(value.date) && value.date > 0;
}

function isSession(value: unknown): value is Session {
  return isHistoryEntry(value) && gameIds.some((id) => value.game === id);
}

function historyKey(game: GameId) {
  // Older builds reject unfamiliar game IDs in the shared play history.
  if (game === 'firstletter') return firstLetterPlayHistoryKey;
  if (game === 'picturepick') return picturePickPlayHistoryKey;
  if (game === 'multiply') return arrayMultiplyPlayHistoryKey;
  if (game === 'fraction') return fractionPlayHistoryKey;
  return playHistoryKey;
}

function readHistoryData(storage: ProfileStorage, key: string): unknown[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('Invalid play history');
  return data;
}

function readHistory(storage: ProfileStorage, now: number, key: string) {
  const data = readHistoryData(storage, key);
  if (!data.every((value): value is Session => isSession(value) && historyKey(value.game) === key)) {
    throw new Error('Invalid play history');
  }
  return data.filter(({ date }) => date > now - windowMs && date <= now);
}

export function mostPlayed(catalog: readonly GameId[], storage = playerStorage(), now = Date.now()) {
  const sessions = historyKeys.flatMap((key) => readHistory(storage, now, key));
  if (sessions.length < 3) return { personalized: false, games: catalog };

  const scores = new Map<GameId, { count: number; recent: number }>();
  for (const { game, date } of sessions) {
    const score = scores.get(game);
    scores.set(game, { count: (score?.count ?? 0) + 1, recent: Math.max(score?.recent ?? 0, date) });
  }
  // Stable sort leaves equally ranked games in the usual catalog order.
  const games = [...catalog].sort((a, b) => {
    const left = scores.get(a);
    const right = scores.get(b);
    return (right?.count ?? 0) - (left?.count ?? 0) || (right?.recent ?? 0) - (left?.recent ?? 0);
  });
  return { personalized: true, games };
}

export function mixedRow(grade: Grade, catalog: readonly GameId[], storage = playerStorage(), now = Date.now()) {
  let latest: Session | undefined;
  let warning = '';
  for (const key of historyKeys) {
    try {
      for (const entry of readHistoryData(storage, key)) {
        if (isSession(entry) && historyKey(entry.game) === key && catalog.includes(entry.game) && entry.date <= now
          && (!latest || entry.date >= latest.date)) latest = entry;
      }
    } catch {
      warning = historyWarning;
    }
  }
  const last = latest?.game;
  return {
    last,
    suggested: gradeSuggestions[grade].filter((id) => id !== last && catalog.includes(id)),
    warning,
  };
}

// One recorder per Arcade run or Practice entry, bound to the player who started it.
export function playSession(
  game: GameId,
  storage = playerStorage(),
  locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
) {
  let recording: Promise<string> | undefined;
  return (date = Date.now()) => recording ??= (async () => {
    try {
      if (!locks) throw new Error('Play history locking is unavailable');
      await locks.request(playHistoryKey, { signal: AbortSignal.timeout(2000) }, () => {
        const key = historyKey(game);
        const now = Date.now();
        const sessions = readHistoryData(storage, key).filter((entry) => {
          if (!isHistoryEntry(entry)) throw new Error('Invalid play history');
          if (!isSession(entry)) return true;
          if (historyKey(entry.game) !== key) throw new Error('Invalid play history');
          return entry.date > now - windowMs && entry.date <= now;
        });
        storage.setItem(key, JSON.stringify([...sessions, { game, date }]));
      });
      return '';
    } catch {
      return historyWarning;
    }
  })();
}
