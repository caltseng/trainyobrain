import { sum } from './game.ts';
import { shuffle } from './shuffle.ts';

export interface QuicksumSettings {
  addends: number;
  maximum: number;
}

export const defaultQuicksumSettings: QuicksumSettings = { addends: 4, maximum: 9 };
export const addendCounts = [2, 3, 4, 5, 6, 7, 8];
export const largestMaximum = 100;

export function generateQuicksum({ addends, maximum }: QuicksumSettings, random = Math.random) {
  if (!addendCounts.includes(addends) || !Number.isInteger(maximum) || maximum < 1 || maximum > largestMaximum) {
    throw new RangeError(`Choose 2-8 numbers and a whole-number maximum from 1-${largestMaximum}.`);
  }
  const numbers = Array.from({ length: addends }, () => 1 + Math.floor(random() * maximum));
  const total = sum(numbers);
  const first = Math.max(1, total - 2);
  const nearby = Array.from({ length: 5 }, (_, i) => first + i).filter((value) => value !== total);
  const distractors = shuffle(nearby, random).slice(0, 3);
  return { numbers, total, choices: shuffle([total, ...distractors], random) };
}
