import { gameIds, type GameId } from './arcade-stats.ts';
import { isObject } from './guards.ts';
import { arrayMultiplyPlayHistoryKey, firstLetterPlayHistoryKey, mostPlayedFlightKey, playerStorage, playHistoryKey } from './players.ts';

type ProfileStorage = ReturnType<typeof playerStorage>;
type Session = { game: GameId; date: number };
const windowMs = 28 * 24 * 60 * 60 * 1000;
export const historyWarning = 'Recent plays could not be loaded or saved.';
export const flightWarning = 'Feature flights could not be loaded or saved.';

export function readMostPlayedFlight(storage = playerStorage()) {
  const saved = storage.getItem(mostPlayedFlightKey);
  if (saved === null || saved === 'on') return true;
  if (saved === 'off') return false;
  throw new Error('Invalid Most played setting');
}

export function saveMostPlayedFlight(enabled: boolean, storage = playerStorage()) {
  storage.setItem(mostPlayedFlightKey, enabled ? 'on' : 'off');
}

function isSession(value: unknown): value is Session {
  return isObject(value) && gameIds.some((id) => value.game === id)
    && typeof value.date === 'number' && Number.isSafeInteger(value.date) && value.date > 0;
}

function historyKey(game: GameId) {
  // Older builds reject unfamiliar game IDs in the shared play history.
  if (game === 'firstletter') return firstLetterPlayHistoryKey;
  if (game === 'multiply') return arrayMultiplyPlayHistoryKey;
  return playHistoryKey;
}

function readHistory(storage: ProfileStorage, now: number, key: string) {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data) || !data.every((value): value is Session => isSession(value) && historyKey(value.game) === key)) {
    throw new Error('Invalid play history');
  }
  return data.filter(({ date }) => date > now - windowMs && date <= now);
}

export function mostPlayed(catalog: readonly GameId[], storage = playerStorage(), now = Date.now()) {
  const sessions = [
    ...readHistory(storage, now, playHistoryKey),
    ...readHistory(storage, now, firstLetterPlayHistoryKey),
    ...readHistory(storage, now, arrayMultiplyPlayHistoryKey),
  ];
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
        const sessions = readHistory(storage, Date.now(), key);
        storage.setItem(key, JSON.stringify([...sessions, { game, date }]));
      });
      return '';
    } catch {
      return historyWarning;
    }
  })();
}
