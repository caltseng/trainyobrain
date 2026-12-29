import { flightWarning, readMostPlayedFlight } from './most-played.ts';
import { animatedPreviewsFlightKey, currentPlayer, playerStorage } from './players.ts';

function loadPreference(read: () => boolean) {
  try {
    return { enabled: read(), warning: '' };
  } catch {
    return { enabled: false, warning: flightWarning };
  }
}

export function loadMostPlayed() {
  return currentPlayer()?.grade ? { enabled: false, warning: '' } : loadPreference(readMostPlayedFlight);
}

export function loadAnimatedPreviews() {
  return loadPreference(() => {
    const saved = playerStorage().getItem(animatedPreviewsFlightKey);
    if (saved === null || saved === 'on') return true;
    if (saved === 'off') return false;
    throw new Error('Invalid Animated game previews setting');
  });
}

export function saveAnimatedPreviews(enabled: boolean) {
  playerStorage().setItem(animatedPreviewsFlightKey, enabled ? 'on' : 'off');
}
