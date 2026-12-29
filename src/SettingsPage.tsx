import { useEffect, useState } from 'react';
import { loadAnimatedPreviews, loadMostPlayed, saveAnimatedPreviews } from './display-preferences.ts';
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

export function SettingsPage() {
  const { enabled, changeSound } = useGameSound();
  const [display, setDisplay] = useState(readDisplay);
  const player = currentPlayer();
  const warning = display.mostPlayed.warning || display.previews.warning;

  useEffect(() => {
    const restoreDisplay = (event: PageTransitionEvent) => {
      if (event.persisted) setDisplay(readDisplay());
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
        <h2 id="settings-heading">Settings</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        <a className="stats-link" href="./">Back to lobby</a>
      </header>
      <fieldset>
        <legend>Sound</legend>
        <Preference id="settings-sound" name="Game sounds" description="Play sound effects during games."
          enabled={enabled} onChange={changeSound} />
        <GameSoundWarning />
      </fieldset>
      <fieldset>
        <legend>Display options</legend>
        {!player?.grade && <Preference id="settings-most-played" name="Most played"
          description="Put your most played games first in the lobby."
          enabled={display.mostPlayed.enabled} onChange={(next) => changeDisplay('mostPlayed', next, saveMostPlayedFlight)} />}
        <Preference id="settings-previews" name="Animated game previews"
          description="Show a short, silent demo in the lobby when reduced motion is off."
          enabled={display.previews.enabled} onChange={(next) => changeDisplay('previews', next, saveAnimatedPreviews)} />
        {warning && <p className="lobby-save-warning" role="status">{warning}</p>}
      </fieldset>
    </section>
  );
}
