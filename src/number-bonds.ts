import { isObject } from './guards.ts';
import { playerStorage } from './players.ts';
import { cannotLoad } from './storage-warnings.ts';
import { keepBest, type BestTimes } from './timing.ts';
import { shuffle } from './shuffle.ts';

export const bondLayouts = { rows: 'Rows', petals: 'Petals' } as const;
export type BondLayout = keyof typeof bondLayouts;

export interface BondSettings {
  tiles: number;
  maximum: number;
  layout: BondLayout;
}
type BondPuzzle = Pick<BondSettings, 'tiles' | 'maximum'>;

type Bond = readonly [number, number, number];
const key = 'trainyobrain.number-bonds.v1';
export const defaultBondSettings: BondSettings = { tiles: 5, maximum: 10, layout: 'petals' };
// Quick choices for the maximum; Custom offers any whole number from 3 to 100.
export const bondMaximumPresets: readonly number[] = [10, 20, 50];

export function isBondLayout(value: unknown): value is BondLayout {
  return value === 'rows' || value === 'petals';
}

/*
 * Petal geometry as fractions of the square flower's width. Petals are spaced evenly from the top,
 * clockwise, each pointing away from the center. The inner end stays far enough out that
 * neighbouring petals cannot touch: at radius r, half a petal's width spans less than half the
 * angle between petals.
 */
export function petalGeometry(count: number) {
  const width = ({ 3: 0.28, 4: 0.26, 5: 0.24, 6: 0.22, 7: 0.2 } as Record<number, number>)[count] ?? 0.18;
  const inner = Math.max(0.14, ((width / 2) / Math.tan(Math.PI / count)) * 1.08);
  const length = Math.min(0.47 - inner, width * 1.4);
  return { width, length, radius: inner + length / 2, inner };
}

export function petalStyles(count: number) {
  const { width, length, radius, inner } = petalGeometry(count);
  return {
    board: { '--petal-size': width, '--petal-length': length, '--flower-center': inner * 1.7 },
    tile(index: number) {
      const angle = index * 360 / count;
      const radians = angle * Math.PI / 180;
      return {
        '--angle': `${angle}deg`,
        left: `${(0.5 + radius * Math.sin(radians)) * 100}%`,
        top: `${(0.5 - radius * Math.cos(radians)) * 100}%`,
      };
    },
  };
}

// Layout is read separately: profiles saved before it existed have none and load as Rows.
export function validBondSettings(value: unknown): value is BondPuzzle {
  return (
    isObject(value) &&
    typeof value.tiles === 'number' &&
    Number.isInteger(value.tiles) &&
    value.tiles >= 3 &&
    value.tiles <= 8 &&
    typeof value.maximum === 'number' &&
    Number.isInteger(value.maximum) &&
    value.maximum >= 3 &&
    value.maximum <= 100
  );
}

export function findBonds(values: readonly number[]): Bond[] {
  const found: Bond[] = [];
  for (let i = 0; i < values.length; i++) {
    for (let j = i + 1; j < values.length; j++) {
      for (let k = j + 1; k < values.length; k++) {
        const [a, b, c] = [values[i], values[j], values[k]].sort((a, b) => a - b);
        if (a + b === c) found.push([i, j, k]);
      }
    }
  }
  return found;
}

export function bondSettingsError(settings: BondPuzzle) {
  if (!validBondSettings(settings)) return 'Choose 3–8 tiles and a whole-number maximum from 3–100.';
  const { tiles, maximum } = settings;
  const minimum = 2 * tiles - 3;
  if (maximum < minimum) {
    return `${tiles} different tiles need a maximum of at least ${minimum} for exactly one number bond. Choose fewer tiles or a higher maximum.`;
  }
  return '';
}

export function generateBonds(
  settings: BondPuzzle,
  random = Math.random,
): { values: number[]; bond: Bond; error?: never } | { error: string; values?: never; bond?: never } {
  const error = bondSettingsError(settings);
  if (error) return { error };
  const { tiles, maximum } = settings;
  for (let attempt = 0; attempt < 24; attempt++) {
    const a = 1 + Math.floor(random() * Math.floor((maximum - 1) / 2));
    const b = a + 1 + Math.floor(random() * (maximum - 2 * a));
    const values = [a, b, a + b];
    for (const candidate of shuffle(
      Array.from({ length: maximum }, (_, i) => i + 1),
      random,
    )) {
      if (values.length === tiles) break;
      if (!values.includes(candidate) && findBonds([...values, candidate]).length === 1) values.push(candidate);
    }
    if (values.length === tiles) {
      shuffle(values, random);
      return { values, bond: findBonds(values)[0] };
    }
  }
  // Finite fallback: this interval's two smallest values make its largest.
  const witness =
    tiles === 3 ? [1, 2, 3] : tiles === 4 ? [1, 2, 4, 5] : Array.from({ length: tiles }, (_, i) => tiles - 2 + i);
  const scale = 1 + Math.floor(random() * Math.floor(maximum / (2 * tiles - 3)));
  const values = shuffle(
    witness.map((value) => value * scale),
    random,
  );
  const bonds = findBonds(values);
  if (bonds.length !== 1) throw new Error('Number Bonds generation did not produce exactly one bond');
  return { values, bond: bonds[0] };
}

export interface BondRound {
  values: readonly number[];
  selected: readonly number[];
  solved: boolean;
  retried: boolean;
}

export function selectBondTile(round: BondRound, index: number): BondRound {
  if (round.solved || !Number.isInteger(index) || index < 0 || index >= round.values.length) return round;
  if (round.selected.includes(index)) return { ...round, selected: round.selected.filter((i) => i !== index) };
  const selected = [...(round.selected.length === 3 ? [] : round.selected), index];
  const solved = selected.length === 3 && findBonds(selected.map((i) => round.values[i])).length === 1;
  return { ...round, selected, solved, retried: round.retried || (selected.length === 3 && !solved) };
}

// Layout only arranges the tiles, so both layouts share best times.
export function bondCategory(settings: BondPuzzle) {
  return `${settings.tiles}:${settings.maximum}`;
}

export function recordBond(best: BestTimes, settings: BondPuzzle, round: BondRound, elapsed: number) {
  return round.solved && !round.retried ? keepBest(best, bondCategory(settings), elapsed) : best;
}

interface BondProfile {
  settings: BondSettings;
  best: BestTimes;
}

export function readBondProfile(storage?: Pick<Storage, 'getItem'>): BondProfile & { warning: string } {
  const initial = { settings: defaultBondSettings, best: {}, warning: '' };
  try {
    const raw = (storage ?? playerStorage()).getItem(key);
    if (raw === null) return initial;
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || !validBondSettings(data.settings) || !isObject(data.best))
      throw new Error('Invalid Number Bonds profile');
    const best: Record<string, number> = {};
    for (const [category, time] of Object.entries(data.best)) {
      const [tiles, maximum] = category.split(':').map(Number);
      if (
        category !== `${tiles}:${maximum}` ||
        !validBondSettings({ tiles, maximum }) ||
        typeof time !== 'number' ||
        !Number.isSafeInteger(time) ||
        time < 1
      )
        throw new Error('Invalid Number Bonds record');
      best[category] = time;
    }
    const { tiles, maximum } = data.settings;
    const layout = (data.settings as { layout?: unknown }).layout;
    return { settings: { tiles, maximum, layout: isBondLayout(layout) ? layout : 'rows' }, best, warning: '' };
  } catch {
    return { ...initial, warning: cannotLoad };
  }
}

export function saveBondProfile(profile: BondProfile, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? playerStorage()).setItem(key, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

type BondSave =
  | { status: 'saved' | 'failed'; previous: BestTimes; profile: BondProfile }
  | { status: 'unreadable'; warning: string };

// Best times are merged into the latest save; an unreadable save is left untouched
// rather than replaced with fallback records.
export function updateBondProfile(
  settings: BondSettings | undefined,
  updateBest: (latest: BestTimes) => BestTimes = (latest) => latest,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): BondSave {
  const saved = readBondProfile(storage);
  if (saved.warning) return { status: 'unreadable', warning: saved.warning };
  const profile = { settings: settings ?? saved.settings, best: updateBest(saved.best) };
  return { status: saveBondProfile(profile, storage) ? 'saved' : 'failed', previous: saved.best, profile };
}
