import { findCombination } from './board.ts';

type Phase = 'grouping' | 'leftovers' | 'total' | 'finished';

export interface Game {
  tiles: readonly (number | null)[];
  target: number;
  selected: readonly number[];
  groups: readonly (readonly { index: number; value: number }[])[];
  phase: Phase;
}

export function sum(values: readonly (number | null)[]) {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

function phaseAfterGrouping(tiles: Game['tiles'], target: number): Phase {
  if (findCombination(tiles, target)) return 'grouping';
  return tiles.some((value) => value !== null) ? 'leftovers' : 'total';
}

export function createGame(tiles: number[], target: number): Game {
  return { tiles: [...tiles], target, selected: [], groups: [], phase: phaseAfterGrouping(tiles, target) };
}

export function selectTile(game: Game, index: number): Game {
  if (game.phase !== 'grouping' || game.tiles[index] == null) return game;
  const selected = game.selected.includes(index)
    ? game.selected.filter((tile) => tile !== index)
    : [...game.selected, index];
  if (sum(selected.map((tile) => game.tiles[tile])) !== game.target) return { ...game, selected };

  const tiles = [...game.tiles];
  const group = selected.map((index) => {
    const value = tiles[index]!;
    tiles[index] = null;
    return { index, value };
  });
  return {
    ...game,
    tiles,
    selected: [],
    groups: [...game.groups, group],
    phase: phaseAfterGrouping(tiles, game.target),
  };
}

export function clearSelection(game: Game): Game {
  return { ...game, selected: [] };
}

export function undoGroup(game: Game): Game {
  const group = game.groups.at(-1);
  if (!group || game.phase === 'finished') return game;
  const tiles = [...game.tiles];
  for (const { index, value } of group) tiles[index] = value;
  return { ...game, tiles, selected: [], groups: game.groups.slice(0, -1), phase: 'grouping' };
}

export function groupedTotal(game: Game) {
  return game.groups.length * game.target;
}

export function submitAnswer(game: Game, input: string): Game {
  if (game.phase !== 'leftovers' && game.phase !== 'total') return game;
  if (!/^[0-9]+$/.test(input.trim())) return game;
  const expected = sum(game.tiles) + (game.phase === 'total' ? groupedTotal(game) : 0);
  if (Number(input) !== expected) return game;
  return { ...game, phase: game.phase === 'leftovers' ? 'total' : 'finished' };
}
