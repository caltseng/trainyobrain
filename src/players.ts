// Player profiles live only in this browser. Each player's saved data uses its own keys, scoped by a
// generated id rather than the name, so renaming keeps data and two players may share a name.

import { isObject } from './guards.ts';
import { isGrade, type Grade } from './grades.ts';
import { withFreshStorage } from './storage-fence.ts';

export const playersKey = 'trainyobrain.players.v1';
export const gameSettingsKey = 'trainyobrain.game-settings.v1';
export const mostPlayedFlightKey = 'trainyobrain.most-played-flight.v1';
export const animatedPreviewsFlightKey = 'trainyobrain.animated-previews-flight.v1';
export const preferredGameFilterKey = 'trainyobrain.preferred-game-filter.v1';
export const playHistoryKey = 'trainyobrain.play-history.v1';
export const firstLetterPlayHistoryKey = 'trainyobrain.first-letter-play-history.v1';
export const arrayMultiplyPlayHistoryKey = 'trainyobrain.array-multiply-play-history.v1';
export const fractionPlayHistoryKey = 'trainyobrain.fraction-sprint-play-history.v1';
export const fractionStatsKey = 'trainyobrain.fraction-sprint-arcade.v1';
export const picturePickPlayHistoryKey = 'trainyobrain.picture-pick-play-history.v1';
export const picturePickStatsKey = 'trainyobrain.picture-pick-arcade.v1';
export const picturePickChoicesStatsKey = 'trainyobrain.picture-pick-choices-arcade.v1';
export const picturePickChoicesArchiveKey = 'trainyobrain.picture-pick-choices-arcade-archive.v1';
export const picturePickChoicesStarsKey = 'trainyobrain.picture-pick-choices-arcade-stars.v1';
export const arcadeArchiveKey = 'trainyobrain.arcade-archive.v1';
export const arcadeStarsKey = 'trainyobrain.arcade-stars.v1';
export const arcadeStatsKey = 'trainyobrain.arcade-stats.v1';
const profileOnlyKeys = [mostPlayedFlightKey, animatedPreviewsFlightKey, preferredGameFilterKey, playHistoryKey, firstLetterPlayHistoryKey, arrayMultiplyPlayHistoryKey, fractionPlayHistoryKey, picturePickPlayHistoryKey] as const;
// Keys saved before profiles existed. They are never moved or rewritten: with no players they are
// used as before, and a first player who takes the existing times simply owns them.
const dataKeys = [
  gameSettingsKey,
  'trainyobrain.make-10.v1',
  'trainyobrain.ten-frame.v1',
  'trainyobrain.number-bonds.v1',
  arcadeStatsKey,
  'trainyobrain.wordmix-arcade.v1',
  'trainyobrain.missing-number-arcade.v1',
  'trainyobrain.first-letter-arcade.v1',
  'trainyobrain.array-multiply.v1',
  'trainyobrain.array-multiply-arcade.v1',
  'trainyobrain.array-multiply-choices-arcade.v1',
  'trainyobrain.array-multiply-eight-choices-arcade.v1',
  fractionStatsKey,
  picturePickStatsKey,
  picturePickChoicesStatsKey,
  picturePickChoicesArchiveKey,
  picturePickChoicesStarsKey,
  arcadeArchiveKey,
  arcadeStarsKey,
] as const;
export const nameLimit = 20;
export const playerLimit = 8;

// Each look pairs a color with a headband symbol, so players differ by shape as well as color.
export const looks = [
  { color: '#ff7a6b', symbol: 'star', label: 'coral star' },
  { color: '#59d8ff', symbol: 'moon', label: 'blue moon' },
  { color: '#ffd24a', symbol: 'bolt', label: 'yellow lightning bolt' },
  { color: '#ff9ad5', symbol: 'heart', label: 'pink heart' },
  { color: '#7cf2b0', symbol: 'flower', label: 'green flower' },
  { color: '#c7a4ff', symbol: 'diamond', label: 'purple diamond' },
] as const;

export interface Player {
  id: string;
  name: string;
  look: number;
  grade?: Grade;
  // This player owns the data saved before profiles existed.
  existing: boolean;
}

interface Roster {
  players: Player[];
  current: string | null;
}

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Result = { ok: true; player?: Player; warning: string } | { ok: false; warning: string };

const unreadable = 'Players could not be loaded in this browser.';
const unsaved = 'This browser could not save players.';

// Serialize browser roster changes with arcade history writes, including claims and removals.
export async function withPlayerRosterWrite(
  write: () => Result, locks: Pick<LockManager, 'request'> | undefined = globalThis.navigator?.locks,
  controller = new AbortController(),
): Promise<Result> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (!locks) return write();
    timeout = setTimeout(() => controller.abort(), 2000);
    return await locks.request(arcadeStatsKey, { signal: controller.signal }, () => withFreshStorage(write));
  } catch {
    return { ok: false, warning: 'This browser could not save players right now. Please try again.' };
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

function isLook(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < looks.length;
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

// Names display as plain text; this only removes invisible controls and keeps them short.
export function cleanName(raw: string) {
  const text = raw
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  const characters = segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text);
  let name = '';
  for (const character of characters.slice(0, nameLimit)) {
    if (name.length + character.length > nameLimit * 3) break;
    name += character;
  }
  return name.trim();
}

function readPlayer(value: unknown, index: number): Player | undefined {
  if (!isObject(value) || typeof value.id !== 'string' || !/^[\da-f]{32}$/.test(value.id)) return;
  const name = typeof value.name === 'string' ? cleanName(value.name) : '';
  const look = isLook(value.look) ? value.look : index % looks.length;
  return { id: value.id, name: name || `Player ${index + 1}`, look, existing: value.existing === true,
    ...(isGrade(value.grade) ? { grade: value.grade } : {}) };
}

// Throws when the roster cannot be read; callers then leave it untouched.
export function readRoster(storage: ReadStorage = localStorage): Roster {
  return parseRoster(storage.getItem(playersKey), false);
}

function parseRoster(raw: string | null, verifyOwnership: boolean): Roster {
  if (raw === null) return { players: [], current: null };
  const data: unknown = JSON.parse(raw);
  if (!isObject(data) || !Array.isArray(data.players)) throw new Error('Invalid players');
  if (verifyOwnership && data.players.length > playerLimit) throw new Error('Too many players');
  const players: Player[] = [];
  data.players.forEach((value, index) => {
    const player = readPlayer(value, index);
    const duplicate = player && players.some(({ id }) => id === player.id);
    const duplicateClaim = player?.existing && players.some(({ existing }) => existing);
    if (verifyOwnership && (!player || duplicate || duplicateClaim || !isObject(value) || typeof value.existing !== 'boolean')) {
      throw new Error('Invalid player ownership');
    }
    if (!player || duplicate) return;
    // Only one player can own the earlier data.
    if (duplicateClaim) player.existing = false;
    players.push(player);
  });
  const current = players.find(({ id }) => id === data.current)?.id ?? players[0]?.id ?? null;
  return { players: players.slice(0, playerLimit), current };
}

function writeRoster(roster: Roster, storage: WriteStorage) {
  storage.setItem(playersKey, JSON.stringify(roster));
}

function scopedKey(key: string, player: Player | null) {
  const profileOnly = profileOnlyKeys.some((candidate) => key === candidate);
  return player && (profileOnly || !player.existing) ? key.replace(/^trainyobrain\./, `trainyobrain.player.${player.id}.`) : key;
}

export function hasEarlierData(storage?: ReadStorage) {
  try {
    const disk = storage ?? localStorage;
    return dataKeys.some((key) => disk.getItem(key) !== null);
  } catch {
    return false;
  }
}

export function hasGuestData(storage: ReadStorage = localStorage) {
  return dataKeys.some((key) => storage.getItem(key) !== null)
    || profileOnlyKeys.some((key) => storage.getItem(key) !== null);
}

// The player for this tab is chosen once and changes only here, so another tab switching players
// never redirects saves from a game in progress. The tab also remembers it in sessionStorage, so
// following a link or reloading keeps this tab's player instead of the one last chosen elsewhere.
// `selection` keeps the tab's remembered choice (a player ID, '' for Guest or null for a fresh tab)
// while the roster cannot resolve it, so a later load never mistakes it for another choice.
let session: { player: Player | null; warning: string; unverified?: true; selection?: string | null } | undefined;
const tabKey = 'trainyobrain.tab-player.v1';
let tab: Pick<Storage, 'getItem' | 'setItem'> | null | undefined;

function tabStorage() {
  if (tab === undefined) {
    try {
      tab = globalThis.sessionStorage ?? null;
    } catch {
      tab = null;
    }
  }
  return tab;
}

function tabPlayerId() {
  try {
    return tabStorage()?.getItem(tabKey) ?? null;
  } catch {
    return null;
  }
}

function rememberTab(player: Player | null) {
  try {
    tabStorage()?.setItem(tabKey, player?.id ?? '');
  } catch {
    // Without sessionStorage the tab falls back to the last player chosen in this browser.
  }
}

function readRosterSnapshot(storage?: ReadStorage) {
  try {
    const raw = (storage ?? localStorage).getItem(playersKey);
    return { roster: parseRoster(raw, false), warning: '', raw };
  } catch {
    return { roster: null, warning: unreadable, raw: null };
  }
}

export function readPlayerRoster(storage?: ReadStorage) {
  const { roster, warning } = readRosterSnapshot(storage);
  return { roster, warning };
}

export function loadPlayers(storage?: ReadStorage) {
  const { roster, warning, raw } = readRosterSnapshot(storage);
  if (!roster) session ??= { player: null, warning, unverified: true, selection: tabPlayerId() };
  else {
    const find = (id: string | null | undefined) => (id ? roster.players.find((player) => player.id === id) : undefined);
    // An empty selection is Guest, not a new tab, unless another player now owns the Guest data.
    const id = !session ? tabPlayerId() : session.selection !== undefined ? session.selection : session.player?.id ?? '';
    const guest = id === '' && !roster.players.some(({ existing }) => existing);
    const player = guest ? null : find(id) ?? find(roster.current) ?? null;
    // A remembered player missing from the roster is not a Guest choice.
    const unresolved = !player && !!id;
    session = { player, warning: '' };
    if (unresolved) session.selection = id;
    try {
      verifyPlayerScope(raw, player);
    } catch {
      session.unverified = true;
    }
    if (!unresolved) rememberTab(player);
  }
  return { roster, warning };
}

export function currentPlayer() {
  if (!session) loadPlayers();
  return session!.player;
}

export const guestStatsId = 'guest';
export const statsOwnershipWarning = 'Stats changes are unavailable because player ownership could not be verified.';
export class StatsOwnershipError extends Error {}

function verifyPlayerScope(raw: string | null, player: Player | null) {
  const { players } = parseRoster(raw, true);
  const valid = player
    ? players.some(({ id, existing }) => id === player.id && existing === player.existing)
    : !players.some(({ existing }) => existing);
  if (!valid) throw new Error('Player or storage scope changed');
}

export function statsWriteStorage(player: Player | null, storage?: WriteStorage, expectedRoster?: string | null): WriteStorage {
  function verify() {
    let disk: WriteStorage;
    let raw: string | null;
    try {
      disk = storage ?? localStorage;
      raw = disk.getItem(playersKey);
      verifyPlayerScope(raw, player);
    } catch (cause) {
      throw new StatsOwnershipError(statsOwnershipWarning, { cause });
    }
    if (expectedRoster !== undefined && raw !== expectedRoster) {
      throw new StatsOwnershipError('The saved player list changed. Reload Stats before changing saved records.');
    }
    return disk;
  }
  return scopedStorage(player, verify(), verify);
}

export function statsPlayers() {
  const active = currentPlayer();
  try {
    const snapshot = localStorage.getItem(playersKey);
    const { players } = parseRoster(snapshot, true);
    return {
      active,
      players,
      guest: !players.some(({ existing }) => existing) && (!active || hasGuestData()),
      warning: '',
      snapshot,
    };
  } catch {
    return { active, players: active ? [active] : [], guest: !active, warning: unreadable };
  }
}

export function statsPlayer(id: string | null, roster = statsPlayers()) {
  if (id === null) return roster.active;
  if (id === guestStatsId) return roster.warning || roster.players.some(({ existing }) => existing) ? undefined : null;
  return roster.players.find((player) => player.id === id);
}

// For tests: forget this tab's player, as a fresh page load would, with an optional sessionStorage.
export function resetPlayerSession(tabStore: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
  session = undefined;
  tab = tabStore;
}

export function practiceWriteStorage(storage?: WriteStorage): WriteStorage {
  return verifiedPlayerStorage(storage);
}

export function verifiedPlayerStorage(storage?: WriteStorage, target?: Player | null): WriteStorage {
  if (target === undefined && !session) loadPlayers(storage);
  const captured = target === undefined ? session : undefined;
  const player = target === undefined ? captured!.player : target;
  return scopedStorage(player, storage, () => {
    // An unavailable selection at launch is not a Guest session, even if the roster recovers.
    if (captured?.unverified || captured?.selection) throw new Error(unreadable);
    const disk = storage ?? localStorage;
    verifyPlayerScope(disk.getItem(playersKey), player);
    return disk;
  });
}

// Bind saves to the current player, and don't recreate removed data or write into claimed guest data.
export function playerStorage(storage?: WriteStorage, player = currentPlayer()): WriteStorage {
  return scopedStorage(player, storage, (key) => {
    const disk = storage ?? localStorage;
    let roster: Roster | null = null;
    try {
      roster = readRoster(disk);
    } catch (error) {
      if (key === gameSettingsKey || profileOnlyKeys.some((candidate) => key === candidate)) throw error;
      // An unreadable roster keeps saving as before rather than stopping the game.
    }
    if (roster && (player ? !roster.players.some(({ id }) => id === player.id) : roster.players.some(({ existing }) => existing))) {
      throw new Error('The current player is no longer available');
    }
    return disk;
  });
}

function scopedStorage(player: Player | null, storage: WriteStorage | undefined, writableDisk: (key: string) => WriteStorage): WriteStorage {
  return {
    getItem: (key) => (storage ?? localStorage).getItem(scopedKey(key, player)),
    setItem: (key, value) => writableDisk(key).setItem(scopedKey(key, player), value),
    removeItem: (key) => writableDisk(key).removeItem(scopedKey(key, player)),
  };
}

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function nextPlayerLook(players: readonly Player[]) {
  const used = new Set(players.map(({ look }) => look));
  const look = looks.findIndex((_, index) => !used.has(index));
  return look >= 0 ? look : players.length % looks.length;
}

export function addPlayer(rawName: string, takeEarlier: boolean, storage?: WriteStorage, selectedLook?: number, grade?: Grade): Result {
  const name = cleanName(rawName);
  if (!name) return { ok: false, warning: 'Choose or type a name.' };
  if (selectedLook !== undefined && !isLook(selectedLook)) return { ok: false, warning: 'Choose a headband color.' };
  if (grade !== undefined && !isGrade(grade)) return { ok: false, warning: 'Choose a grade or General.' };
  let roster: Roster;
  let disk: WriteStorage;
  try {
    disk = storage ?? localStorage;
    roster = parseRoster(disk.getItem(playersKey), true);
  } catch {
    return { ok: false, warning: unreadable };
  }
  if (roster.players.length >= playerLimit) return { ok: false, warning: `This browser can keep up to ${playerLimit} players.` };
  const player: Player = {
    id: newId(),
    name,
    look: selectedLook ?? nextPlayerLook(roster.players),
    ...(grade === undefined ? {} : { grade }),
    existing: takeEarlier && roster.players.length === 0 && hasEarlierData(disk),
  };
  try {
    writeRoster({ players: [...roster.players, player], current: player.id }, disk);
  } catch {
    return { ok: false, warning: unsaved };
  }
  session = { player, warning: '' };
  rememberTab(player);
  return { ok: true, player, warning: '' };
}

export function renamePlayer(id: string, rawName: string, storage?: WriteStorage): Result {
  return editPlayer(id, { name: rawName }, storage);
}

export function editPlayer(id: string, profile: Pick<Player, 'name' | 'grade'>, storage?: WriteStorage): Result {
  const name = cleanName(profile.name);
  if (!name) return { ok: false, warning: 'Type a name.' };
  if (profile.grade !== undefined && !isGrade(profile.grade)) return { ok: false, warning: 'Choose a grade or General.' };
  return updatePlayer(id, { ...profile, name }, storage);
}

export function changePlayerLook(id: string, look: number, storage?: WriteStorage): Result {
  if (!isLook(look)) return { ok: false, warning: 'Choose a headband color.' };
  return updatePlayer(id, { look }, storage);
}

function updatePlayer(id: string, change: Partial<Pick<Player, 'name' | 'grade' | 'look'>>, storage?: WriteStorage): Result {
  try {
    const disk = storage ?? localStorage;
    const roster = parseRoster(disk.getItem(playersKey), true);
    const player = roster.players.find((candidate) => candidate.id === id);
    if (!player) return { ok: false, warning: 'That player is no longer here.' };
    const updated = { ...player, ...change };
    writeRoster({ ...roster, players: roster.players.map((candidate) => (candidate.id === id ? updated : candidate)) }, disk);
    if (session?.player?.id === id) session.player = updated;
    return { ok: true, player: updated, warning: '' };
  } catch {
    return { ok: false, warning: unsaved };
  }
}

export function choosePlayer(id: string, storage?: WriteStorage): Result {
  let roster: Roster;
  let disk: WriteStorage;
  try {
    disk = storage ?? localStorage;
    roster = readRoster(disk);
  } catch {
    return { ok: false, warning: unreadable };
  }
  const player = roster.players.find((candidate) => candidate.id === id);
  if (!player) return { ok: false, warning: 'That player is no longer here.' };
  session = { player, warning: '' };
  rememberTab(player);
  try {
    writeRoster({ ...parseRoster(disk.getItem(playersKey), true), current: id }, disk);
    return { ok: true, player, warning: '' };
  } catch {
    // The switch still applies in this tab; only remembering it after a reload failed.
    return { ok: true, player, warning: 'This browser could not remember the player after a reload.' };
  }
}

export function removePlayer(id: string, storage?: WriteStorage): Result {
  let roster: Roster;
  let disk: WriteStorage;
  try {
    disk = storage ?? localStorage;
    roster = parseRoster(disk.getItem(playersKey), true);
  } catch {
    return { ok: false, warning: unreadable };
  }
  const player = roster.players.find((candidate) => candidate.id === id);
  if (!player) return { ok: false, warning: 'That player is no longer here.' };
  const players = roster.players.filter((candidate) => candidate.id !== id);
  const current = roster.current === id ? (players[0]?.id ?? null) : roster.current;
  try {
    writeRoster({ players, current }, disk);
  } catch {
    return { ok: false, warning: 'This browser could not remove the player.' };
  }
  if (!session || session.player?.id === id) {
    session = { player: players.find((candidate) => candidate.id === current) ?? null, warning: '' };
    rememberTab(session.player);
  }
  let warning = '';
  for (const key of dataKeys) {
    try {
      disk.removeItem(scopedKey(key, player));
    } catch {
      warning = `Some of ${player.name}'s saved times could not be erased.`;
    }
  }
  for (const key of profileOnlyKeys) {
    try {
      disk.removeItem(scopedKey(key, player));
    } catch {
      warning = `Some of ${player.name}'s saved data could not be erased.`;
    }
  }
  return { ok: true, player, warning };
}

export function bestLabel(player: Player | null = currentPlayer()) {
  return player ? `Personal best for ${player.name}!` : 'Personal best!';
}
