import { flightWarning, readMostPlayedFlight } from './most-played.ts';
import { animatedPreviewsFlightKey, currentPlayer, playerStorage, preferredGameFilterKey, verifiedPlayerStorage } from './players.ts';

export const gameFilters = ['All', 'Numbers', 'Reading'] as const;
export type GameFilter = (typeof gameFilters)[number];
const categoryWarning = 'The preferred lobby category could not be loaded or saved.';

function loadPreference(read: () => boolean) {
  try {
    return { enabled: read(), warning: '' };
  } catch {
    return { enabled: false, warning: flightWarning };
  }
}

export function loadMostPlayed(player = currentPlayer(), storage = playerStorage(undefined, player)) {
  return loadPreference(() => readMostPlayedFlight(storage, !player?.grade));
}

export function loadPreferredGameFilter(storage = playerStorage()): { value: GameFilter; warning: string } {
  try {
    const saved = storage.getItem(preferredGameFilterKey);
    if (saved === null) return { value: 'All', warning: '' };
    const value = gameFilters.find((filter) => filter === saved);
    if (value) return { value, warning: '' };
  } catch {
    return { value: 'All', warning: categoryWarning };
  }
  return { value: 'All', warning: categoryWarning };
}

export function savePreferredGameFilter(value: GameFilter, storage = verifiedPlayerStorage()) {
  try {
    storage.setItem(preferredGameFilterKey, value);
    return '';
  } catch {
    return categoryWarning;
  }
}

export function loadAnimatedPreviews(storage = playerStorage()) {
  return loadPreference(() => {
    const saved = storage.getItem(animatedPreviewsFlightKey);
    if (saved === null || saved === 'on') return true;
    if (saved === 'off') return false;
    throw new Error('Invalid Animated game previews setting');
  });
}

export function saveAnimatedPreviews(enabled: boolean, storage = verifiedPlayerStorage()) {
  storage.setItem(animatedPreviewsFlightKey, enabled ? 'on' : 'off');
}
