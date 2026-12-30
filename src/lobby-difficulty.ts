import { arrayChoicePresets, arrayMaximumPresets } from './array-multiply.ts';
import type { GameId } from './arcade-stats.ts';
import { levels } from './board.ts';
import { fractionLevels } from './fraction-sprint.ts';
import { bondMaximumPresets } from './number-bonds.ts';
import type { GameSettings } from './player-settings.ts';
import { picturePickChoiceCounts } from './picture-pick.ts';
import { defaultQuicksumSettings } from './quicksum.ts';
import { defaultWordMixMaximum, maxWordLength, minWordLength } from './wordmix.ts';

export type DifficultySettings = Omit<GameSettings, 'missing' | 'firstletter'>;
export const difficultyLabels = ['Easy', 'Medium', 'Hard'] as const;
export const difficultyPresets = {
  grid: ['easy', 'medium', 'hard'] as const,
  frame: [{ size: 5, mode: 'count' }, { size: 10, mode: 'count' }, { size: 10, mode: 'missing' }] satisfies GameSettings['frame'][],
  bonds: bondMaximumPresets.map((maximum, index) => ({ tiles: 5 + index, maximum })),
  quicksum: [{ addends: 2, maximum: 5 }, defaultQuicksumSettings, { addends: 4, maximum: 20 }],
  wordmix: [minWordLength, defaultWordMixMaximum, maxWordLength],
  picturepick: picturePickChoiceCounts,
  fraction: ['easy', 'medium', 'hard'] as const,
  multiply: arrayMaximumPresets.map((maximum, index) => ({ maximum, choiceCount: arrayChoicePresets[index] })),
};

function choices<T>(current: T, presets: readonly T[], hint: (value: T) => string, save: (value: T) => string) {
  const fields = current && typeof current === 'object' ? new Map(Object.entries(current)) : null;
  return presets.map((value, index) => ({
    label: difficultyLabels[index],
    hint: hint(value),
    selected: fields && value && typeof value === 'object'
      ? Object.entries(value).every(([key, field]) => Object.is(fields.get(key), field))
      : Object.is(current, value),
    save: () => save(value),
  }));
}

export function lobbyDifficulty(
  game: GameId, settings: DifficultySettings,
  saveGame: <K extends keyof DifficultySettings>(id: K, edit: (value: GameSettings[K]) => GameSettings[K]) => string,
) {
  switch (game) {
    case 'grid':
      return choices(settings.grid.level, difficultyPresets.grid, (level) => `${levels[level].size} × ${levels[level].size} board`,
        (level) => saveGame(game, (latest) => ({ ...latest, level })));
    case 'frame':
      return choices<GameSettings['frame']>(settings.frame, difficultyPresets.frame,
        ({ size, mode }) => mode === 'count' ? `Count up to ${size}` : `Find what's missing from ${size}`,
        (value) => saveGame(game, () => value));
    case 'bonds': {
      const { tiles, maximum } = settings.bonds;
      return choices({ tiles, maximum }, difficultyPresets.bonds,
        ({ tiles, maximum }) => `${tiles} tiles · numbers up to ${maximum}`,
        (value) => saveGame(game, (latest) => ({ ...latest, ...value })));
    }
    case 'quicksum':
      return choices(settings.quicksum, difficultyPresets.quicksum,
        ({ addends, maximum }) => `${addends} numbers up to ${maximum}`,
        (value) => saveGame(game, () => value));
    case 'wordmix':
      return choices(settings.wordmix, difficultyPresets.wordmix,
        (value) => `Up to ${value} letters`, (value) => saveGame(game, () => value));
    case 'picturepick':
      return choices(settings.picturepick, difficultyPresets.picturepick,
        (value) => `${value} word choices`, (value) => saveGame(game, () => value));
    case 'fraction':
      return choices(settings.fraction, difficultyPresets.fraction,
        (level) => fractionLevels[level].hint, (level) => saveGame(game, () => level));
    case 'multiply':
      return choices<GameSettings['multiply']>(settings.multiply, difficultyPresets.multiply,
        ({ maximum, choiceCount }) => `Factors up to ${maximum} · ${choiceCount} choices`,
        (value) => saveGame(game, () => value));
    default:
      return [];
  }
}
