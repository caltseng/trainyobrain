import { playerStorage } from './players.ts';
import { shuffle } from './shuffle.ts';
import { cannotLoad } from './storage-warnings.ts';

export const arrayMaximumPresets = [5, 9, 12] as const;
export type ArrayMaximum = (typeof arrayMaximumPresets)[number];
export const arrayProfileKey = 'trainyobrain.array-multiply.v1';

export function isArrayMaximum(value: unknown): value is ArrayMaximum {
  return value === 5 || value === 9 || value === 12;
}

export function readArrayProfile(storage?: Pick<Storage, 'getItem'>): { maximum: ArrayMaximum; warning: string } {
  try {
    const raw = (storage ?? playerStorage()).getItem(arrayProfileKey);
    const maximum = raw === null ? arrayMaximumPresets[0] : Number(raw);
    if (!isArrayMaximum(maximum) || (raw !== null && raw !== String(maximum))) {
      throw new Error('Invalid saved Array Multiply maximum');
    }
    return { maximum, warning: '' };
  } catch {
    return { maximum: arrayMaximumPresets[0], warning: cannotLoad };
  }
}

type Dimensions = { rows: number; columns: number };

export function generateArrayMultiply(maximum: ArrayMaximum, previous?: Dimensions, random = Math.random) {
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
  bank.push(...shuffle(smallNumbers, random).slice(0, 5 - bank.length));
  return { rows, columns, total, choices: shuffle(bank, random) };
}
