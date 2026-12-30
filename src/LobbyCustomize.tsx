import { useLayoutEffect, useRef, useState } from 'react';
import { ArrayMultiplySettings, BondSettings, FractionLevelSettings, FrameSettings, GridSettings, PicturePickSettings, QuicksumSettings, WordMixSettings } from './GameSettings.tsx';
import { NumberOptions } from './NumberOptions.tsx';
import { gameCatalog, type GameId } from './arcade-stats.ts';
import { bondSettingsError } from './number-bonds.ts';
import { mergeEditedSettings, type GameSettings, type PlayMode, type playerSettings } from './player-settings.ts';

export type LobbySettings = Omit<GameSettings, 'firstletter' | 'missing'> & { mode: PlayMode; rounds: Record<string, number> };

function editedFields<T extends object>(previous: T, draft: T) {
  for (const key in draft) {
    if (!Object.is(previous[key], draft[key])) return (latest: T) => mergeEditedSettings(latest, previous, draft);
  }
}

export function LobbyCustomize({ game, settings, store, onSaved, onClose, onApply }: {
  game: GameId;
  settings: LobbySettings;
  store: ReturnType<typeof playerSettings>;
  onSaved: (mode: PlayMode) => void;
  onClose: () => void;
  onApply?: (draft: LobbySettings) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState(settings);
  const [error, setError] = useState('');
  const hasControls = game !== 'missing' && game !== 'firstletter';

  useLayoutEffect(() => {
    dialog.current?.showModal();
    heading.current?.focus();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  function done() {
    const invalid = game === 'bonds' && bondSettingsError(draft.bonds);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (onApply) {
      onApply(draft);
      close();
      return;
    }
    const common = {
      mode: draft.mode !== settings.mode ? draft.mode : undefined,
      rounds: draft.rounds[game] !== settings.rounds[game] ? draft.rounds[game] : undefined,
    };
    let warning;
    switch (game) {
      case 'grid': warning = store.saveLobby(game, { ...common, edit: editedFields(settings.grid, draft.grid) }); break;
      case 'frame': warning = store.saveLobby(game, { ...common, edit: editedFields(settings.frame, draft.frame) }); break;
      case 'bonds': warning = store.saveLobby(game, { ...common, edit: editedFields(settings.bonds, draft.bonds) }); break;
      case 'quicksum': warning = store.saveLobby(game, { ...common, edit: editedFields(settings.quicksum, draft.quicksum) }); break;
      case 'wordmix': warning = store.saveLobby(game, { ...common, edit: settings.wordmix === draft.wordmix ? undefined : () => draft.wordmix }); break;
      case 'picturepick': warning = store.saveLobby(game, { ...common, edit: settings.picturepick === draft.picturepick ? undefined : () => draft.picturepick }); break;
      case 'multiply': warning = store.saveLobby(game, { ...common, edit: editedFields(settings.multiply, draft.multiply) }); break;
      case 'fraction': warning = store.saveLobby(game, { ...common, edit: settings.fraction === draft.fraction ? undefined : () => draft.fraction }); break;
      default: warning = store.saveLobby(game, common);
    }
    if (warning) {
      setError(`${warning} The changes were not applied.`);
      return;
    }
    onSaved(draft.mode);
    close();
  }

  return (
    <dialog className="lobby-customize" ref={dialog} aria-labelledby="customize-title" onCancel={(event) => {
      event.preventDefault();
      close();
    }}>
      <h2 id="customize-title" ref={heading} tabIndex={-1}>Customize {gameCatalog[game].name}</h2>
      <form className="lobby-form lobby-customize-form" onChange={() => setError('')} onSubmit={(event) => {
        event.preventDefault();
        done();
      }}>
        <fieldset className="mode-picker">
          <legend className="visually-hidden">Play mode</legend>
          <label><input type="radio" name="mode" checked={draft.mode === 'regular'} onChange={() => setDraft({ ...draft, mode: 'regular' })} /><span>Practice</span></label>
          <label><input type="radio" name="mode" checked={draft.mode === 'arcade'} onChange={() => setDraft({ ...draft, mode: 'arcade' })} /><span>Arcade</span></label>
        </fieldset>
        <div className="lobby-options">
          {draft.mode === 'arcade' && <label className="lobby-rounds">
            <span>Rounds</span>
            <select value={draft.rounds[game]} onChange={(event) => setDraft({
              ...draft, rounds: { ...draft.rounds, [game]: Number(event.target.value) },
            })}>
              <NumberOptions min={1} max={99} />
            </select>
          </label>}
          {hasControls && <fieldset className="settings">
            <legend className="visually-hidden">{gameCatalog[game].name} settings</legend>
            {game === 'grid' && <GridSettings value={draft.grid} onChange={(changes) => setDraft({ ...draft, grid: { ...draft.grid, ...changes } })} />}
            {game === 'frame' && <FrameSettings value={draft.frame} onChange={(changes) => setDraft({ ...draft, frame: { ...draft.frame, ...changes } })} />}
            {game === 'bonds' && <BondSettings value={draft.bonds} onChange={(bonds) => setDraft({ ...draft, bonds })} />}
            {game === 'quicksum' && <QuicksumSettings value={draft.quicksum} onChange={(quicksum) => setDraft({ ...draft, quicksum })} />}
            {game === 'wordmix' && <WordMixSettings value={draft.wordmix} onChange={(wordmix) => setDraft({ ...draft, wordmix })} />}
            {game === 'picturepick' && <PicturePickSettings value={draft.picturepick} onChange={(picturepick) => setDraft({ ...draft, picturepick })} />}
            {game === 'multiply' && <ArrayMultiplySettings value={draft.multiply} onChange={(changes) => setDraft({ ...draft, multiply: { ...draft.multiply, ...changes } })} />}
            {game === 'fraction' && <FractionLevelSettings value={draft.fraction} onChange={(fraction) => setDraft({ ...draft, fraction })} />}
          </fieldset>}
        </div>
        {error && <p className="lobby-error" role="alert">{error}</p>}
        <div className="lobby-customize-actions">
          <button type="button" onClick={close}>Cancel</button>
          <button type="submit" className="primary">Done</button>
        </div>
      </form>
    </dialog>
  );
}
