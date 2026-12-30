import { flightWarning, readMostPlayedFlight } from './most-played.ts';
import { animatedPreviewsFlightKey, currentPlayer, playerStorage } from './players.ts';

function loadPreference(read: () => boolean) {
  try {
    return { enabled: read(), warning: '' };
  } catch {
    return { enabled: false, warning: flightWarning };
  }
}

export function loadMostPlayed(player = currentPlayer(), storage = playerStorage(undefined, player)) {
  return player?.grade ? { enabled: false, warning: '' } : loadPreference(() => readMostPlayedFlight(storage));
}

export function loadAnimatedPreviews(storage = playerStorage()) {
  return loadPreference(() => {
    const saved = storage.getItem(animatedPreviewsFlightKey);
    if (saved === null || saved === 'on') return true;
    if (saved === 'off') return false;
    throw new Error('Invalid Animated game previews setting');
  });
}

export function saveAnimatedPreviews(enabled: boolean, storage = playerStorage()) {
  storage.setItem(animatedPreviewsFlightKey, enabled ? 'on' : 'off');
}
