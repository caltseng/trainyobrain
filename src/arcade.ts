export interface ArcadePlay<Settings> {
  settings: Settings;
  finished: boolean;
  onComplete: (milliseconds: number) => void;
}

export const defaultArcadeRounds = 10;

export function validArcadeRounds(rounds: number) {
  return Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 99;
}

export type ArcadeCelebrationVariant = 'lift' | 'flip';
const celebrationKey = 'trainyobrain.arcade-celebration';
let lastCelebration: ArcadeCelebrationVariant | null = null;

export function nextArcadeCelebration(): ArcadeCelebrationVariant {
  try {
    const previous = sessionStorage.getItem(celebrationKey) ?? lastCelebration;
    const next = previous === 'lift' ? 'flip' : 'lift';
    sessionStorage.setItem(celebrationKey, next);
    lastCelebration = next;
  } catch (error) {
    console.warn('Could not retain the arcade celebration across navigation.', error);
    lastCelebration = lastCelebration === 'lift' ? 'flip' : 'lift';
  }
  return lastCelebration;
}
