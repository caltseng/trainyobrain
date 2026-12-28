import { playerStorage } from './players.ts';
import { shuffle } from './shuffle.ts';
import { cannotLoad } from './storage-warnings.ts';

export const arrayMaximumPresets = [5, 9, 12] as const;
export type ArrayMaximum = (typeof arrayMaximumPresets)[number];
export const arrayChoicePresets = [5, 6, 8] as const;
export type ArrayChoiceCount = (typeof arrayChoicePresets)[number];
export type ArraySettings = { maximum: ArrayMaximum; choiceCount: ArrayChoiceCount };
export const defaultArraySettings: ArraySettings = { maximum: 5, choiceCount: 6 };
export const legacyArrayChoiceCount = 5;
export const arrayProfileKey = 'trainyobrain.array-multiply.v1';

export function isArrayMaximum(value: unknown): value is ArrayMaximum {
  return value === 5 || value === 9 || value === 12;
}

export function isArrayChoiceCount(value: unknown): value is ArrayChoiceCount {
  return value === 5 || value === 6 || value === 8;
}

// Earlier builds offered 4 choices. Saved settings move up to 5, but their Arcade records stay separate.
export const retiredArrayChoiceCount = 4;
export type RecordedArrayChoiceCount = ArrayChoiceCount | typeof retiredArrayChoiceCount;

export function isRecordedArrayChoiceCount(value: unknown): value is RecordedArrayChoiceCount {
  return value === retiredArrayChoiceCount || isArrayChoiceCount(value);
}

export function upgradeArrayChoiceCount(value: unknown) {
  return value === retiredArrayChoiceCount ? arrayChoicePresets[0] : value;
}

export function arrayArcadeCategory({ maximum, choiceCount }: { maximum: ArrayMaximum; choiceCount: RecordedArrayChoiceCount }) {
  return choiceCount === legacyArrayChoiceCount ? `multiply:${maximum}` : `multiply:${maximum}:${choiceCount}`;
}

export function readArrayProfile(storage?: Pick<Storage, 'getItem'>): { maximum: ArrayMaximum; warning: string; saved: boolean } {
  try {
    const raw = (storage ?? playerStorage()).getItem(arrayProfileKey);
    const maximum = raw === null ? arrayMaximumPresets[0] : Number(raw);
    if (!isArrayMaximum(maximum) || (raw !== null && raw !== String(maximum))) {
      throw new Error('Invalid saved Array Multiply maximum');
    }
    return { maximum, warning: '', saved: raw !== null };
  } catch {
    return { maximum: arrayMaximumPresets[0], warning: cannotLoad, saved: false };
  }
}

type Dimensions = { rows: number; columns: number };

export function generateArrayMultiply({ maximum, choiceCount }: ArraySettings, previous?: Dimensions, random = Math.random) {
  const size = maximum * maximum;
  let index = Math.floor(random() * (previous ? size - 1 : size));
  if (previous && index >= (previous.rows - 1) * maximum + previous.columns - 1) index++;
  const rows = Math.floor(index / maximum) + 1;
  const columns = index % maximum + 1;
  const total = rows * columns;
  const bank = [...new Set([rows, columns, total])];
  if (total > maximum) {
    const nearTotals = [...new Set([total - rows, total + rows, total - columns, total + columns])]
      .filter((value) => value > maximum && value <= size);
    bank.push(...shuffle(nearTotals, random).slice(0, 1));
  }
  const smallNumbers = Array.from({ length: maximum }, (_, i) => i + 1)
    .filter((value) => !bank.includes(value));
  bank.push(...shuffle(smallNumbers, random).slice(0, choiceCount - bank.length));
  if (bank.length < choiceCount) {
    const largerNumbers = Array.from({ length: size - maximum }, (_, i) => maximum + i + 1)
      .filter((value) => !bank.includes(value));
    bank.push(...shuffle(largerNumbers, random).slice(0, choiceCount - bank.length));
  }
  return { rows, columns, total, choices: bank.sort((a, b) => a - b) };
}
