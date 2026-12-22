export const levels = {
  beginner: { label: 'Beginner', size: 3, max: 9, target: 10 },
  easy: { label: 'Easy', size: 4, max: 9, target: 10 },
  medium: { label: 'Medium', size: 5, max: 9, target: 10 },
  hard: { label: 'Hard', size: 6, max: 9, target: 10 },
  advanced: { label: 'Advanced', size: 4, max: 20, target: 20 },
} as const;

export const modes = { leftovers: 'Tens and Leftovers', perfect: 'Perfect Tens' } as const;
export type Level = keyof typeof levels;
export type Mode = keyof typeof modes;

type Random = () => number;

function choose(min: number, max: number, random: Random) {
  return min + Math.floor(random() * (max - min + 1));
}

function split(total: number, count: number, max: number, random: Random) {
  const values: number[] = [];
  for (let slots = count - 1; slots >= 0; slots--) {
    const value = choose(Math.max(1, total - slots * max), Math.min(max, total - slots), random);
    values.push(value);
    total -= value;
  }
  return values;
}

export function generateBoard(level: Level, mode: Mode, random: Random = Math.random) {
  const { size, max, target } = levels[level];
  const leftoverCount = mode === 'leftovers' ? choose(2, 3, random) : 0;
  let slots = size ** 2 - leftoverCount;
  const values = leftoverCount ? split(choose(leftoverCount, target - 1, random), leftoverCount, max, random) : [];
  if (level === 'advanced' && random() < 0.3) {
    values.push(target);
    slots--;
  }
  while (slots > 0) {
    // Reserve room for at least two tiles in every remaining group.
    const sizes = [2, 3, 4].filter((count) => count <= slots && slots - count !== 1);
    const count = sizes[choose(0, sizes.length - 1, random)];
    values.push(...split(target, count, max, random));
    slots -= count;
  }
  for (let i = values.length - 1; i > 0; i--) {
    const j = choose(0, i, random);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

export function findCombination(tiles: readonly (number | null)[], target: number): number[] | null {
  const paths: (number[] | undefined)[] = new Array(target + 1);
  paths[0] = [];
  for (const [index, value] of tiles.entries()) {
    if (value === null) continue;
    for (let sum = target; sum >= value; sum--) {
      const previous = paths[sum - value];
      if (previous && !paths[sum]) paths[sum] = [...previous, index];
    }
    if (paths[target]) return paths[target];
  }
  return null;
}
