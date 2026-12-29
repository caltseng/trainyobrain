import type { GameId } from './arcade-stats.ts';

export interface ArcadePlay<Settings> {
  settings: Settings;
  finished: boolean;
  onWrongAnswer: () => void;
  onAnswer: (prompt: string, submitted: string, correct?: string, step?: number) => void;
  onComplete: (milliseconds: number) => void;
}

export function defaultArcadeRounds(game: GameId) {
  return game === 'grid' ? 5 : 10;
}

export function validArcadeRounds(rounds: number) {
  return Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 99;
}

const celebrations = ['lift', 'flip', 'smash', 'blast', 'dance', 'finish'] as const;
export type ArcadeCelebrationVariant = (typeof celebrations)[number];
const celebrationKey = 'trainyobrain.arcade-celebration';
let lastCelebration: ArcadeCelebrationVariant | null = null;

export function nextArcadeCelebration(): ArcadeCelebrationVariant {
  let previous: string | null = lastCelebration;
  try {
    previous ??= sessionStorage.getItem(celebrationKey);
  } catch (error) {
    console.warn('Could not read the previous arcade celebration.', error);
  }
  const index = celebrations.findIndex((variant) => variant === previous);
  lastCelebration = celebrations[(index + 1) % celebrations.length];
  try {
    sessionStorage.setItem(celebrationKey, lastCelebration);
  } catch (error) {
    console.warn('Could not retain the arcade celebration across navigation.', error);
  }
  return lastCelebration;
}
