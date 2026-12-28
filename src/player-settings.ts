import { defaultArcadeRounds, validArcadeRounds } from './arcade.ts';
import { gameIds, type GameId } from './arcade-stats.ts';
import { arrayMaximumPresets, isArrayMaximum, readArrayProfile, type ArrayMaximum } from './array-multiply.ts';
import { levels, modes } from './board.ts';
import { isKey, isObject } from './guards.ts';
import { bondSettingsError, defaultBondSettings, isBondLayout, readBondProfile, validBondSettings, type BondSettings } from './number-bonds.ts';
import { currentPlayer, gameSettingsKey, playerStorage } from './players.ts';
import { initialPreferences, readProfile, type BoardSettings } from './profile.ts';
import { addendCounts, defaultQuicksumSettings, validQuicksumMaximum } from './quicksum.ts';
import { initialFrameSettings, isFrameMode, readFrameProfile } from './ten-frame.ts';
import { cannotLoad, cannotSave } from './storage-warnings.ts';
import { defaultWordMixMaximum, validWordMixMaximum } from './wordmix.ts';

export type PlayMode = 'arcade' | 'regular';

export function mergeEditedSettings<T extends object>(latest: T, previous: T, draft: T): T {
  const merged = { ...latest };
  for (const key in draft) {
    if (!Object.is(previous[key], draft[key])) merged[key] = draft[key];
  }
  return merged;
}

interface GameSettings {
  grid: BoardSettings;
  frame: typeof initialFrameSettings;
  bonds: BondSettings;
  quicksum: typeof defaultQuicksumSettings;
  wordmix: number;
  missing: null;
  firstletter: null;
  multiply: ArrayMaximum;
}

type StorageView = ReturnType<typeof playerStorage>;
type Setting<T> = { value: T; warning: string };
type Rule<T> = {
  defaults: T;
  valid: (value: unknown) => value is T;
  legacy?: (storage: StorageView) => Setting<T>;
};

function boardSettings({ level, mode, timed }: BoardSettings): BoardSettings {
  return { level, mode, timed };
}

const rules: { [K in GameId]: Rule<GameSettings[K]> } = {
  grid: {
    defaults: boardSettings(initialPreferences),
    valid: (value): value is BoardSettings => isObject(value) && isKey(value.level, levels)
      && isKey(value.mode, modes) && typeof value.timed === 'boolean',
    legacy: (storage) => {
      const { preferences, warning } = readProfile(storage);
      return { value: boardSettings(preferences), warning };
    },
  },
  frame: {
    defaults: initialFrameSettings,
    valid: (value): value is GameSettings['frame'] => isObject(value) && isFrameMode(value.mode)
      && (value.size === 5 || value.size === 10),
    legacy: (storage) => {
      const { size, mode, warning } = readFrameProfile(storage);
      return { value: { size, mode }, warning };
    },
  },
  bonds: {
    defaults: defaultBondSettings,
    valid: (value): value is BondSettings => isObject(value) && isBondLayout(value.layout)
      && validBondSettings(value) && !bondSettingsError(value),
    legacy: (storage) => {
      const { settings, warning } = readBondProfile(storage);
      return { value: settings, warning };
    },
  },
  quicksum: {
    defaults: defaultQuicksumSettings,
    valid: (value): value is GameSettings['quicksum'] => isObject(value) && typeof value.addends === 'number'
      && addendCounts.includes(value.addends) && typeof value.maximum === 'number' && validQuicksumMaximum(value.maximum),
  },
  wordmix: {
    defaults: defaultWordMixMaximum,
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
  multiply: {
    defaults: arrayMaximumPresets[0],
    valid: isArrayMaximum,
    legacy: (storage) => {
      const { maximum, warning } = readArrayProfile(storage);
      return { value: maximum, warning };
    },
  },
};

function validMode(value: unknown): value is PlayMode {
  return value === 'arcade' || value === 'regular';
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
    if ((count !== undefined && (typeof count !== 'number' || !validArcadeRounds(count)))
      || (games[id] !== undefined && !rules[id].valid(games[id]))) throw new Error(`Invalid saved settings for ${id}`);
  }
  return { ...data, mode, rounds, games };
}

export function playerSettings(disk?: Parameters<typeof playerStorage>[0]) {
  const playerId = currentPlayer()?.id;
  const storage = playerStorage(disk);

  function game<K extends GameId>(id: K, value: unknown): Setting<GameSettings[K]> {
    const rule = rules[id];
    return rule.valid(value) ? { value, warning: '' } : rule.legacy?.(storage) ?? { value: rule.defaults, warning: '' };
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
        game: <K extends GameId>(id: K) => game(id, saved.games[id]),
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
    saveGame: <K extends GameId>(id: K, edit: (latest: GameSettings[K]) => GameSettings[K]) => update((saved) => {
      const latest = game(id, saved.games[id]);
      if (latest.warning) return undefined;
      const value = edit(latest.value);
      return rules[id].valid(value) ? { ...saved, games: { ...saved.games, [id]: value } } : undefined;
    }),
  };
}
