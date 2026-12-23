export interface ArcadePlay<Settings> {
  settings: Settings;
  finished: boolean;
  onComplete: (milliseconds: number) => void;
}

export const defaultArcadeRounds = 10;

export function validArcadeRounds(rounds: number) {
  return Number.isSafeInteger(rounds) && rounds > 0;
}
