import { useEffect, useState } from 'react';
import { gameFilters, loadAnimatedPreviews, loadMostPlayed, loadPreferredGameFilter, saveAnimatedPreviews, savePreferredGameFilter } from './display-preferences.ts';
import { GameSoundWarning, useGameSound } from './GameSound.tsx';
import { flightWarning, saveMostPlayedFlight } from './most-played.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';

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

function readDisplay() {
  return { mostPlayed: loadMostPlayed(), previews: loadAnimatedPreviews() };
}

export function SettingsPage({ panel = false }: { panel?: boolean }) {
  const { enabled, changeSound } = useGameSound();
  const [display, setDisplay] = useState(readDisplay);
  const [category, setCategory] = useState(loadPreferredGameFilter);
  const player = currentPlayer();
  const warning = display.mostPlayed.warning || display.previews.warning || category.warning;

  useEffect(() => {
    const restoreDisplay = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setDisplay(readDisplay());
        setCategory(loadPreferredGameFilter());
      }
    };
    window.addEventListener('pageshow', restoreDisplay);
    return () => window.removeEventListener('pageshow', restoreDisplay);
  }, []);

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
        <h2 id="settings-heading" tabIndex={panel ? -1 : undefined}>{panel ? 'Parent settings' : 'Settings'}</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        {!panel && <a className="stats-link" href="./">Back to lobby</a>}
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
          enabled={display.mostPlayed.enabled} onChange={(next) => changeDisplay('mostPlayed', next, saveMostPlayedFlight)} />
        <Preference id="settings-previews" name="Animated game previews"
          description="Show a short, silent demo in the lobby when reduced motion is off."
          enabled={display.previews.enabled} onChange={(next) => changeDisplay('previews', next, saveAnimatedPreviews)} />
        <label className="settings-preference">
          <span>Preferred lobby category</span>
          <select value={category.value} onChange={(event) => {
            const value = gameFilters.find((filter) => filter === event.target.value);
            if (!value) return;
            const warning = savePreferredGameFilter(value);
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
