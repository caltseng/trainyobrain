import { useState } from 'react';
import type { GameId } from './arcade-stats.ts';
import { playerSettings } from './player-settings.ts';

export function useGameSettings<K extends GameId>(id: K) {
  const [{ store, value, loadWarning }] = useState(() => {
    const store = playerSettings();
    const saved = store.read();
    const game = saved.game(id);
    return { store, value: game.value, loadWarning: saved.warning || game.warning };
  });
  const [warning, setWarning] = useState(loadWarning);

  return {
    value,
    warning,
    save: (edit: (latest: typeof value) => typeof value) => {
      const warning = store.saveGame(id, edit);
      setWarning(warning);
      return warning;
    },
  };
}
