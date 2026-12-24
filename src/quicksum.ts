import { sum } from './game.ts';
import { shuffle } from './shuffle.ts';

export interface QuicksumSettings {
  addends: number;
  maximum: number;
}

export const defaultQuicksumSettings: QuicksumSettings = { addends: 3, maximum: 9 };
export const addendCounts = [2, 3, 4, 5, 6, 7, 8];
export const largestMaximum = 100;

export function validQuicksumMaximum(maximum: number) {
  return Number.isInteger(maximum) && maximum >= 1 && maximum <= largestMaximum;
}

export function generateQuicksum({ addends, maximum }: QuicksumSettings, random = Math.random) {
  if (!addendCounts.includes(addends) || !validQuicksumMaximum(maximum)) {
    throw new RangeError(`Choose 2-8 numbers and a whole-number maximum from 1-${largestMaximum}.`);
  }
  const numbers = Array.from({ length: addends }, () => 1 + Math.floor(random() * maximum));
  const total = sum(numbers);
  const choices = [total];
  const lowerChoices = Math.floor(random() * Math.min(total, 4));
  const maximumGap = 3;
  let lower = total;
  for (let remaining = lowerChoices; remaining > 0; remaining--) {
    // Leave room for the rest of the lower choices above zero.
    lower -= 1 + Math.floor(random() * Math.min(maximumGap, lower - remaining));
    choices.push(lower);
  }
  let higher = total;
  while (choices.length < 4) {
    higher += 1 + Math.floor(random() * maximumGap);
    choices.push(higher);
  }
  return { numbers, total, choices: shuffle(choices, random) };
}
