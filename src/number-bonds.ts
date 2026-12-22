import { keepBest, type BestTimes } from './timing.ts';

export interface BondSettings {
  tiles: number;
  maximum: number;
}

export type Bond = readonly [number, number, number];
const key = 'trainyobrain.number-bonds.v1';
export const defaultBondSettings: BondSettings = { tiles: 5, maximum: 20 };

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validBondSettings(value: unknown): value is BondSettings {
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

function shuffle(values: number[], random: () => number) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

export function generateBonds(
  settings: BondSettings,
  random = Math.random,
): { values: number[]; bond: Bond; error?: never } | { error: string; values?: never; bond?: never } {
  if (!validBondSettings(settings)) return { error: 'Choose 3–8 tiles and a whole-number maximum from 3–100.' };
  const { tiles, maximum } = settings;
  const minimum = 2 * tiles - 3;
  if (maximum < minimum) {
    return {
      error: `${tiles} different tiles need a maximum of at least ${minimum} for exactly one number bond. Choose fewer tiles or a higher maximum.`,
    };
  }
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
  const scale = 1 + Math.floor(random() * Math.floor(maximum / minimum));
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

export function bondCategory(settings: BondSettings) {
  return `${settings.tiles}:${settings.maximum}`;
}

export function recordBond(best: BestTimes, settings: BondSettings, round: BondRound, elapsed: number) {
  return round.solved && !round.retried ? keepBest(best, bondCategory(settings), elapsed) : best;
}

interface BondProfile {
  settings: BondSettings;
  best: BestTimes;
}

export function readBondProfile(storage?: Pick<Storage, 'getItem'>): BondProfile & { warning: string } {
  const initial = { settings: defaultBondSettings, best: {}, warning: '' };
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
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
    return { settings: data.settings, best, warning: '' };
  } catch {
    return { ...initial, warning: 'Saved progress could not be loaded.' };
  }
}

export function saveBondProfile(profile: BondProfile, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? window.localStorage).setItem(key, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
