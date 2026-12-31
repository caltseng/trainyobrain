import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { gameFilters, loadAnimatedPreviews, loadMostPlayed, loadPreferredGameFilter, saveAnimatedPreviews, savePreferredGameFilter } from './display-preferences.ts';
import { GameSoundProvider, GameSoundWarning, useGameSound } from './GameSound.tsx';
import { flightWarning, saveMostPlayedFlight } from './most-played.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer, verifiedPlayerStorage } from './players.ts';

type SettingsPlayer = ReturnType<typeof currentPlayer>;
type SettingsStorage = ReturnType<typeof verifiedPlayerStorage>;

function Preference({ id, name, description, enabled, onChange }: {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <label className="settings-preference">
      <span>
        <span id={id}>{name}</span>
        <small id={`${id}-hint`}>{description}</small>
      </span>
      <input type="checkbox" aria-labelledby={id} aria-describedby={`${id}-hint`} checked={enabled}
        onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function readDisplay(player: SettingsPlayer, storage?: SettingsStorage) {
  return { mostPlayed: loadMostPlayed(player, storage), previews: loadAnimatedPreviews(storage) };
}

function SettingsPanel({ title, player, action, storage, focusHeading }: {
  title: string; player: SettingsPlayer; action?: ReactNode; storage?: SettingsStorage; focusHeading?: boolean;
}) {
  const { enabled, changeSound } = useGameSound();
  const [display, setDisplay] = useState(() => readDisplay(player, storage));
  const [category, setCategory] = useState(() => loadPreferredGameFilter(storage));
  const warning = display.mostPlayed.warning || display.previews.warning || category.warning;

  useEffect(() => {
    const restoreDisplay = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setDisplay(readDisplay(player, storage));
        setCategory(loadPreferredGameFilter(storage));
      }
    };
    window.addEventListener('pageshow', restoreDisplay);
    return () => window.removeEventListener('pageshow', restoreDisplay);
  }, [player, storage]);

  function changeDisplay(key: keyof typeof display, next: boolean, save: (value: boolean) => void) {
    try {
      save(next);
      setDisplay((previous) => ({ ...previous, [key]: { enabled: next, warning: '' } }));
    } catch {
      setDisplay((previous) => ({ ...previous, [key]: { ...previous[key], warning: flightWarning } }));
    }
  }

  return (
    <section className="settings-page" aria-labelledby="settings-heading">
      <header className="stats-header">
        <h2 id="settings-heading" tabIndex={focusHeading ? -1 : undefined}>{title}</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        {action}
      </header>
      <fieldset>
        <legend>Sound</legend>
        <Preference id="settings-sound" name="Game sounds" description="Play sound effects during games."
          enabled={enabled} onChange={changeSound} />
        <GameSoundWarning />
      </fieldset>
      <fieldset>
        <legend>Display options</legend>
        <Preference id="settings-most-played" name="Most played"
          description={player?.grade ? 'Sort other games by play frequency after your grade suggestions.' : 'Put your most played games first in the lobby.'}
          enabled={display.mostPlayed.enabled}
          onChange={(next) => changeDisplay('mostPlayed', next, (value) => saveMostPlayedFlight(value, storage))} />
        <Preference id="settings-previews" name="Animated game previews"
          description="Show a short, silent demo in the lobby when reduced motion is off."
          enabled={display.previews.enabled}
          onChange={(next) => changeDisplay('previews', next, (value) => saveAnimatedPreviews(value, storage))} />
        <label className="settings-preference">
          <span>Preferred lobby category</span>
          <select value={category.value} onChange={(event) => {
            const value = gameFilters.find((filter) => filter === event.target.value);
            if (!value) return;
            const warning = savePreferredGameFilter(value, storage);
            setCategory({ value: warning ? category.value : value, warning });
          }}>
            {gameFilters.map((filter) => <option key={filter}>{filter}</option>)}
          </select>
        </label>
        {warning && <p className="lobby-save-warning" role="status">{warning}</p>}
      </fieldset>
    </section>
  );
}

export function SettingsPage({ panel = false }: { panel?: boolean }) {
  return <SettingsPanel title={panel ? 'Parent settings' : 'Settings'} player={currentPlayer()} focusHeading={panel}
    action={panel ? undefined : <a className="stats-link" href="./">Back to lobby</a>} />;
}

export function ParentSettings({ player, explicitPlayer }: { player: SettingsPlayer; explicitPlayer: boolean }) {
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const storage = useMemo(() => verifiedPlayerStorage(undefined, explicitPlayer ? player : undefined), [player, explicitPlayer]);

  useLayoutEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  return <>
    <button ref={opener} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Parent settings</button>
    <dialog className="stats-dialog parent-settings-dialog" ref={dialog} aria-labelledby="settings-heading"
      onClose={() => {
        setOpen(false);
        opener.current?.focus({ preventScroll: true });
      }}>
      {open && <GameSoundProvider storage={storage}>
        <SettingsPanel title="Parent settings" player={player} storage={storage}
          action={<button type="button" onClick={() => dialog.current?.close()}>Close</button>} />
      </GameSoundProvider>}
    </dialog>
  </>;
}
