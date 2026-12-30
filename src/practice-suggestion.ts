import { describeCategory, type ArcadeRun, type GameId } from './arcade-stats.ts';
import { arrayArcadeCategory, isArrayChoiceCount, isArrayMaximum, legacyArrayChoiceCount } from './array-multiply.ts';
import { levels, modes, type Level } from './board.ts';
import { fractionArcadeCategory, isFractionLevel } from './fraction-sprint.ts';
import { isKey } from './guards.ts';
import { difficultyLabels, difficultyPresets } from './lobby-difficulty.ts';
import { bondSettingsError } from './number-bonds.ts';
import type { GameSettings } from './player-settings.ts';
import { isFrameMode } from './ten-frame.ts';
import { isPicturePickChoices, picturePickArcadeCategory } from './picture-pick.ts';

type Settings = Partial<Omit<GameSettings, 'firstletter' | 'missing' | 'bonds'>> & {
  bonds?: Pick<GameSettings['bonds'], 'tiles' | 'maximum'>;
};

export interface PracticeSuggestion {
  game: GameId;
  settings: Settings;
  difficulty: string;
  label: string;
  reason: string;
}

export function suggestPractice(run: ArcadeRun): PracticeSuggestion | undefined {
  const description = describeCategory(run.category);
  if (!description) return;
  const { game, label: originalLabel } = description;
  const [, first, second] = run.category.split(':');
  const clean = run.firstTries?.every(Boolean);

  function choice<T>(
    current: T | undefined, presets: readonly T[], category: (value: T) => string,
    settings: (value: T) => Settings, easier: (candidate: T, current: T) => boolean,
    labelDifficulty: (value: T, index: number) => string = (_value, index) => difficultyLabels[index] ?? 'Custom',
    customLower?: (value: T) => T | undefined,
  ): PracticeSuggestion {
    const neutral = current === undefined || clean === undefined;
    const lower = current !== undefined && clean === false
      ? [...presets].reverse().find((candidate) => easier(candidate, current)) ?? customLower?.(current)
      : undefined;
    const value = neutral ? presets[0] : lower ?? current;
    const index = presets.findIndex((preset) => category(preset) === category(value));
    return {
      game, settings: settings(value), difficulty: labelDifficulty(value, index),
      label: describeCategory(category(value))?.label ?? originalLabel,
      reason: neutral ? 'First-try score or playable settings are unavailable. Try this starting setup.'
        : clean ? 'You answered every question on the first try. Repeat the same difficulty to build consistency.'
        : lower !== undefined ? 'Some questions needed a retry. Try an easier setup for the same game.'
        : 'Some questions needed a retry. There is no easier preset for these settings; try them again without time pressure.',
    };
  }

  switch (game) {
    case 'grid': {
      const mode = isKey(second, modes) ? second : 'leftovers';
      const order = Object.keys(levels);
      return choice<Level>(isKey(first, levels) ? first : undefined, ['beginner', ...difficultyPresets.grid],
        (level) => `grid:${level}:${mode}`, (level) => ({ grid: { level, mode, timed: false } }),
        (a, b) => order.indexOf(a) < order.indexOf(b), (level) => levels[level].label);
    }
    case 'frame': {
      const size = Number(first);
      return choice<GameSettings['frame']>(isFrameMode(second) && (size === 5 || size === 10) ? { size, mode: second } : undefined,
        difficultyPresets.frame, ({ size, mode }) => `frame:${size}:${mode}`, (frame) => ({ frame }),
        (a, b) => a.size <= b.size && (a.mode === b.mode ? a.size < b.size : a.mode === 'count'));
    }
    case 'bonds': {
      const current = { tiles: Number(first), maximum: Number(second) };
      return choice(bondSettingsError(current) ? undefined : current,
        difficultyPresets.bonds, ({ tiles, maximum }) => `bonds:${tiles}:${maximum}`, (bonds) => ({ bonds }),
        (a, b) => a.tiles <= b.tiles && a.maximum <= b.maximum && (a.tiles < b.tiles || a.maximum < b.maximum));
    }
    case 'quicksum':
      return choice({ addends: Number(first), maximum: Number(second) }, difficultyPresets.quicksum,
        ({ addends, maximum }) => `quicksum:${addends}:${maximum}`, (quicksum) => ({ quicksum }),
        (a, b) => a.addends <= b.addends && a.maximum <= b.maximum && (a.addends < b.addends || a.maximum < b.maximum),
        undefined, ({ addends, maximum }) => maximum > 1 ? { addends, maximum: maximum - 1 }
          : addends > 2 ? { addends: addends - 1, maximum } : undefined);
    case 'wordmix':
      return choice(Number(first), difficultyPresets.wordmix, (value) => `wordmix:${value}`, (wordmix) => ({ wordmix }),
        (a, b) => a < b);
    case 'picturepick': {
      const count = first === undefined ? 4 : Number(first);
      return choice(isPicturePickChoices(count) ? count : undefined, difficultyPresets.picturepick,
        picturePickArcadeCategory, (picturepick) => ({ picturepick }), (a, b) => a < b);
    }
    case 'fraction':
      return choice(isFractionLevel(first) ? first : undefined, difficultyPresets.fraction, fractionArcadeCategory,
        (fraction) => ({ fraction }), (a, b) => difficultyPresets.fraction.indexOf(a) < difficultyPresets.fraction.indexOf(b));
    case 'multiply': {
      const maximum = Number(first);
      const choiceCount = second === undefined ? legacyArrayChoiceCount : Number(second);
      return choice(isArrayMaximum(maximum) && isArrayChoiceCount(choiceCount) ? { maximum, choiceCount } : undefined,
        difficultyPresets.multiply, arrayArcadeCategory, (multiply) => ({ multiply }),
        (a, b) => a.maximum <= b.maximum && a.choiceCount <= b.choiceCount && (a.maximum < b.maximum || a.choiceCount < b.choiceCount));
    }
    default:
      return {
        game, settings: {}, label: description.label, difficulty: 'Fixed settings',
        reason: clean === undefined ? 'First-try score is unavailable. Try this starting setup.'
          : clean ? 'You answered every question on the first try. Repeat the same setup to build consistency.'
          : 'Some questions needed a retry. This game has one setup; try it again without time pressure.',
      };
  }
}
