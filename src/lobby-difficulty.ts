import { arrayChoicePresets, arrayMaximumPresets } from './array-multiply.ts';
import type { GameId } from './arcade-stats.ts';
import { levels } from './board.ts';
import { fractionLevels } from './fraction-sprint.ts';
import { bondMaximumPresets } from './number-bonds.ts';
import type { GameSettings, playerSettings } from './player-settings.ts';
import { defaultQuicksumSettings } from './quicksum.ts';
import { defaultWordMixMaximum, maxWordLength, minWordLength } from './wordmix.ts';

type Store = ReturnType<typeof playerSettings>;
const labels = ['Easy', 'Medium', 'Hard'] as const;

function choices<T>(current: T, presets: readonly T[], hint: (value: T) => string, save: (value: T) => string) {
  const fields = current && typeof current === 'object' ? new Map(Object.entries(current)) : null;
  return presets.map((value, index) => ({
    label: labels[index],
    hint: hint(value),
    selected: fields && value && typeof value === 'object'
      ? Object.entries(value).every(([key, field]) => Object.is(fields.get(key), field))
      : Object.is(current, value),
    save: () => save(value),
  }));
}

export function lobbyDifficulty(game: GameId, settings: Omit<GameSettings, 'missing' | 'firstletter'>, store: Store) {
  switch (game) {
    case 'grid':
      return choices(settings.grid.level, ['easy', 'medium', 'hard'] as const, (level) => `${levels[level].size} × ${levels[level].size} board`,
        (level) => store.saveGame(game, (latest) => ({ ...latest, level })));
    case 'frame':
      return choices<GameSettings['frame']>(settings.frame, [{ size: 5, mode: 'count' }, { size: 10, mode: 'count' }, { size: 10, mode: 'missing' }],
        ({ size, mode }) => mode === 'count' ? `Count up to ${size}` : `Find what's missing from ${size}`,
        (value) => store.saveGame(game, () => value));
    case 'bonds': {
      const { tiles, maximum } = settings.bonds;
      return choices([tiles, maximum], bondMaximumPresets.map((max, index) => [5 + index, max]),
        ([count, max]) => `${count} tiles · numbers up to ${max}`,
        ([tiles, maximum]) => store.saveGame(game, (latest) => ({ ...latest, tiles, maximum })));
    }
    case 'quicksum':
      return choices(settings.quicksum, [{ addends: 2, maximum: 5 }, defaultQuicksumSettings, { addends: 4, maximum: 20 }],
        ({ addends, maximum }) => `${addends} numbers up to ${maximum}`,
        (value) => store.saveGame(game, () => value));
    case 'wordmix':
      return choices(settings.wordmix, [minWordLength, defaultWordMixMaximum, maxWordLength],
        (value) => `Up to ${value} letters`, (value) => store.saveGame(game, () => value));
    case 'fraction':
      return choices(settings.fraction, ['easy', 'medium', 'hard'] as const,
        (level) => fractionLevels[level].hint, (level) => store.saveGame(game, () => level));
    case 'multiply':
      return choices<GameSettings['multiply']>(settings.multiply, [
        { maximum: arrayMaximumPresets[0], choiceCount: arrayChoicePresets[0] },
        { maximum: arrayMaximumPresets[1], choiceCount: arrayChoicePresets[1] },
        { maximum: arrayMaximumPresets[2], choiceCount: arrayChoicePresets[2] },
      ], ({ maximum, choiceCount }) => `Factors up to ${maximum} · ${choiceCount} choices`,
      (value) => store.saveGame(game, () => value));
    default:
      return [];
  }
}
