import { defaultArcadeRounds, validArcadeRounds } from './arcade.ts';
import { gameIds, type GameId } from './arcade-stats.ts';
import { defaultArraySettings, isArrayChoiceCount, isArrayMaximum, readArrayProfile, upgradeArrayChoiceCount, type ArraySettings } from './array-multiply.ts';
import { levels, modes } from './board.ts';
import { defaultFractionLevel, isFractionLevel, type FractionLevel } from './fraction-sprint.ts';
import type { Grade } from './grades.ts';
import { isKey, isObject } from './guards.ts';
import { bondSettingsError, defaultBondSettings, isBondLayout, readBondProfile, validBondSettings, type BondSettings } from './number-bonds.ts';
import { currentPlayer, gameSettingsKey, verifiedPlayerStorage } from './players.ts';
import { defaultPicturePickChoices, isPicturePickChoices, type PicturePickChoices } from './picture-pick.ts';
import { initialPreferences, readProfile, type BoardSettings } from './profile.ts';
import { addendCounts, defaultQuicksumSettings, largestMaximum, validQuicksumMaximum } from './quicksum.ts';
import { initialFrameSettings, isFrameMode, readFrameProfile } from './ten-frame.ts';
import { cannotLoad, cannotSave } from './storage-warnings.ts';
import { defaultWordMixMaximum, maxWordLength, validWordMixMaximum } from './wordmix.ts';

export type PlayMode = 'arcade' | 'regular';

export function mergeEditedSettings<T extends object>(latest: T, previous: T, draft: T): T {
  const merged = { ...latest };
  for (const key in draft) {
    if (!Object.is(previous[key], draft[key])) merged[key] = draft[key];
  }
  return merged;
}

export interface GameSettings {
  grid: BoardSettings;
  frame: typeof initialFrameSettings;
  bonds: BondSettings;
  quicksum: typeof defaultQuicksumSettings;
  wordmix: number;
  missing: null;
  firstletter: null;
  picturepick: PicturePickChoices;
  multiply: ArraySettings;
  fraction: FractionLevel;
}

type StorageView = ReturnType<typeof verifiedPlayerStorage>;
type Setting<T> = { value: T; warning: string };
type Rule<T> = {
  defaults: T;
  valid: (value: unknown) => value is T;
  gradeDefault?: (value: T, grade: Grade) => T;
  legacy?: (storage: StorageView) => Setting<T> & { customized: boolean };
  decode?: (games: Record<string, unknown>) => unknown;
  encode?: (value: T) => Record<string, unknown>;
};

function boardSettings({ level, mode, timed }: BoardSettings): BoardSettings {
  return { level, mode, timed };
}

const rules: { [K in GameId]: Rule<GameSettings[K]> } = {
  grid: {
    defaults: boardSettings(initialPreferences),
    gradeDefault: (value, grade) => grade === 'Adult' || grade === 'Second Grade' ? { ...value, level: 'hard' }
      : grade === 'First Grade' ? { ...value, level: 'easy' } : value,
    valid: (value): value is BoardSettings => isObject(value) && isKey(value.level, levels)
      && isKey(value.mode, modes) && typeof value.timed === 'boolean',
    legacy: (storage) => {
      const { preferences, warning } = readProfile(storage);
      return { value: boardSettings(preferences), warning, customized: preferences.level !== initialPreferences.level };
    },
  },
  frame: {
    defaults: initialFrameSettings,
    gradeDefault: (value, grade) => grade === 'Adult' ? { size: 10, mode: 'missing' }
      : grade === 'Pre-K' || grade === 'Kindergarten' ? { ...value, size: 10 } : value,
    valid: (value): value is GameSettings['frame'] => isObject(value) && isFrameMode(value.mode)
      && (value.size === 5 || value.size === 10),
    legacy: (storage) => {
      const { size, mode, warning } = readFrameProfile(storage);
      return { value: { size, mode }, warning, customized: size !== initialFrameSettings.size || mode !== initialFrameSettings.mode };
    },
  },
  bonds: {
    defaults: defaultBondSettings,
    gradeDefault: (value, grade) => {
      if (grade === 'Pre-K') return { ...value, tiles: 4, maximum: 5 };
      if (grade === 'Adult') return { ...value, tiles: 8, maximum: 50 };
      const maximum = grade === 'Second Grade' ? 20 : 10;
      // A lower maximum may not fit the existing number of distinct tiles.
      const tiles = Math.min(value.tiles, Math.floor((maximum + 3) / 2));
      return { ...value, tiles, maximum };
    },
    valid: (value): value is BondSettings => isObject(value) && isBondLayout(value.layout)
      && validBondSettings(value) && !bondSettingsError(value),
    legacy: (storage) => {
      const { settings, warning } = readBondProfile(storage);
      // Older saves cannot distinguish the former 5-tile/20 maximum default from a deliberate choice.
      return { value: settings, warning, customized: settings.tiles !== defaultBondSettings.tiles || settings.maximum !== defaultBondSettings.maximum };
    },
  },
  quicksum: {
    defaults: defaultQuicksumSettings,
    gradeDefault: (value, grade) => grade === 'Adult' ? { addends: Math.max(...addendCounts), maximum: largestMaximum }
      : grade === 'Second Grade' ? { addends: 4, maximum: 9 }
      : grade === 'First Grade' ? { addends: 3, maximum: 9 } : value,
    valid: (value): value is GameSettings['quicksum'] => isObject(value) && typeof value.addends === 'number'
      && addendCounts.includes(value.addends) && typeof value.maximum === 'number' && validQuicksumMaximum(value.maximum),
  },
  wordmix: {
    defaults: defaultWordMixMaximum,
    gradeDefault: (value, grade) => grade === 'Adult' ? maxWordLength
      : grade === 'Second Grade' ? 6 : grade === 'First Grade' ? 5 : value,
    valid: (value): value is number => typeof value === 'number' && validWordMixMaximum(value),
  },
  missing: {
    defaults: null,
    valid: (value): value is null => value === null,
  },
  firstletter: {
    defaults: null,
    valid: (value): value is null => value === null,
  },
  picturepick: {
    defaults: defaultPicturePickChoices,
    valid: isPicturePickChoices,
    // Older builds still expect null and ignore the additional choice-count field.
    decode: ({ picturepick, picturePickChoices }) => picturePickChoices === undefined
      ? picturepick === null ? defaultPicturePickChoices : picturepick : picturePickChoices,
    encode: (picturePickChoices) => ({ picturepick: null, picturePickChoices }),
  },
  fraction: { defaults: defaultFractionLevel, valid: isFractionLevel },
  multiply: {
    defaults: defaultArraySettings,
    gradeDefault: (value, grade) => grade === 'Adult' ? { ...value, maximum: 12 } : value,
    valid: (value): value is ArraySettings => isObject(value) && isArrayMaximum(value.maximum)
      && isArrayChoiceCount(value.choiceCount),
    // Keep the existing numeric fields so older builds can still read all game settings. They do not know
    // 8 choices, so they see 6 while multiplyChoiceCount keeps 8. A 4-choice setting now plays with 5.
    decode: ({ multiply, multiplyChoices, multiplyChoiceCount }) => multiply === undefined && multiplyChoices === undefined
      ? undefined : {
        maximum: multiply,
        choiceCount: multiplyChoices === undefined ? defaultArraySettings.choiceCount
          : multiplyChoiceCount === 8 && multiplyChoices === 6 ? 8 : upgradeArrayChoiceCount(multiplyChoices),
      },
    encode: ({ maximum, choiceCount }) => ({
      multiply: maximum, multiplyChoices: choiceCount === 8 ? 6 : choiceCount, multiplyChoiceCount: choiceCount,
    }),
    legacy: (storage) => {
      const { maximum, warning, saved } = readArrayProfile(storage);
      return { value: { ...defaultArraySettings, maximum }, warning, customized: saved };
    },
  },
};

function validMode(value: unknown): value is PlayMode {
  return value === 'arcade' || value === 'regular';
}

function savedGame(id: GameId, games: Record<string, unknown>) {
  const decode = rules[id].decode;
  return decode ? decode(games) : games[id];
}

function readSaved(storage: StorageView) {
  const raw = storage.getItem(gameSettingsKey);
  if (raw === null) return { mode: undefined, rounds: {}, games: {} };
  const data: unknown = JSON.parse(raw);
  if (!isObject(data) || !isObject(data.rounds) || !isObject(data.games)
    || (data.mode !== undefined && !validMode(data.mode))) throw new Error('Invalid saved game settings');
  const { mode, rounds, games } = data;
  for (const id of gameIds) {
    const count = rounds[id];
    const value = savedGame(id, games);
    if ((count !== undefined && (typeof count !== 'number' || !validArcadeRounds(count)))
      || (value !== undefined && !rules[id].valid(value))) throw new Error(`Invalid saved settings for ${id}`);
  }
  return { ...data, mode, rounds, games };
}

export function playerSettings(disk?: Parameters<typeof verifiedPlayerStorage>[0]) {
  const { id: playerId, grade } = currentPlayer() ?? {};
  const storage = verifiedPlayerStorage(disk);

  function game<K extends GameId>(id: K, value: unknown): Setting<GameSettings[K]> {
    const rule = rules[id];
    if (rule.valid(value)) return { value, warning: '' };
    const { value: fallback, warning, customized } = rule.legacy?.(storage)
      ?? { value: rule.defaults, warning: '', customized: false };
    // Combined legacy records can contain untouched defaults just from playing or changing sound.
    if ((id === 'grid' || grade === 'Adult') && customized && !warning && rule.valid(fallback)) {
      return { value: fallback, warning };
    }
    return { value: grade && rule.gradeDefault ? rule.gradeDefault(fallback, grade) : fallback, warning };
  }

  function read() {
    try {
      const saved = readSaved(storage);
      return {
        mode: saved.mode ?? 'arcade',
        rounds: (id: GameId) => {
          const rounds = saved.rounds[id];
          return typeof rounds === 'number' ? rounds : defaultArcadeRounds(id);
        },
        game: <K extends GameId>(id: K) => game(id, savedGame(id, saved.games)),
        warning: '',
      } as const;
    } catch {
      return { mode: 'arcade', rounds: defaultArcadeRounds, game: <K extends GameId>(id: K) => game(id, undefined), warning: cannotLoad } as const;
    }
  }

  function update(change: (saved: ReturnType<typeof readSaved>) => ReturnType<typeof readSaved> | undefined) {
    if (currentPlayer()?.id !== playerId) return cannotSave;
    try {
      const next = change(readSaved(storage));
      if (next === undefined) return cannotSave;
      storage.setItem(gameSettingsKey, JSON.stringify(next));
      return '';
    } catch {
      return cannotSave;
    }
  }

  return {
    read,
    saveMode: (mode: PlayMode) => update((saved) => validMode(mode) ? { ...saved, mode } : undefined),
    saveRounds: (id: GameId, rounds: number) => update((saved) => validArcadeRounds(rounds)
      ? { ...saved, rounds: { ...saved.rounds, [id]: rounds } } : undefined),
    saveGame: <K extends GameId>(id: K, edit: (latest: GameSettings[K]) => GameSettings[K]) => saveLobby(id, { edit }),
    saveLobby,
  };

  function saveLobby<K extends GameId>(id: K, { mode, rounds, edit }: {
    mode?: PlayMode;
    rounds?: number;
    edit?: (latest: GameSettings[K]) => GameSettings[K];
  }) {
    if (mode === undefined && rounds === undefined && !edit) return '';
    return update((saved) => {
      if ((mode !== undefined && !validMode(mode)) || (rounds !== undefined && !validArcadeRounds(rounds))) return undefined;
      const next = { ...saved, mode: mode ?? saved.mode, rounds: rounds === undefined ? saved.rounds : { ...saved.rounds, [id]: rounds } };
      if (!edit) return next;
      const rule = rules[id];
      const latest = game(id, savedGame(id, saved.games));
      if (latest.warning) return undefined;
      const value = edit(latest.value);
      if (!rule.valid(value)) return undefined;
      return { ...next, games: { ...next.games, ...(rule.encode?.(value) ?? { [id]: value }) } };
    });
  }
}
