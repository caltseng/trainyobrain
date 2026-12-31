import { useRef, useState, type FormEvent } from 'react';
import { grades, isGrade, type Grade } from './grades.ts';
import { addPlayer, cleanName, hasGuestData, loadPlayers, looks, nameLimit, withPlayerRosterWrite } from './players.ts';
import { PlayerBadge } from './PlayerProfiles.tsx';
import { cannotLoad, cannotSave } from './storage-warnings.ts';
import { TrainingHome } from './TrainingHome.tsx';
import './first-visit.css';

const dismissalKey = 'trainyobrain.first-visit.v1';
const names = ['Brainy', 'Thinky', 'Sparky'];

function firstVisit() {
  const { roster } = loadPlayers();
  if (!roster || roster.players.length) return { welcome: false, warning: '' };
  try {
    return { welcome: localStorage.getItem(dismissalKey) !== 'done' && !hasGuestData(), warning: '' };
  } catch {
    return { welcome: false, warning: cannotLoad };
  }
}

export function FirstVisitLobby({ onActiveGame }: { onActiveGame: (id?: string) => void }) {
  const [screen, setScreen] = useState(firstVisit);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<Grade>();
  const [look, setLook] = useState<number>();
  const [error, setError] = useState('');
  const nameInput = useRef<HTMLInputElement>(null);
  const enter = useRef(false);
  const submitting = useRef(false);

  function finish(warning = '') {
    try {
      localStorage.setItem(dismissalKey, 'done');
    } catch {
      warning = [warning, cannotSave].filter(Boolean).join(' ');
    }
    enter.current = true;
    setScreen({ welcome: false, warning });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const nickname = cleanName(name);
    if (nickname || grade || look !== undefined) {
      submitting.current = true;
      const result = await withPlayerRosterWrite(() => {
        // A different tab may have created a player or saved guest progress while the form was open.
        const { roster, warning } = loadPlayers();
        if (!roster) return { ok: false, warning };
        try {
          if (roster.players.length || hasGuestData()) {
            return { ok: true, warning: 'Setup was skipped because this browser already has saved play or a player.' };
          }
        } catch {
          return { ok: false, warning: cannotLoad };
        }
        return addPlayer(nickname || 'Player', false, undefined, look, grade);
      });
      submitting.current = false;
      if (!result.ok) {
        setError(result.warning);
        return;
      }
      finish(result.warning);
      return;
    }
    finish();
  }

  if (!screen.welcome) {
    return <TrainingHome onActiveGame={onActiveGame} focusLobby={enter.current} entryWarning={screen.warning} />;
  }

  return (
    <section className="first-visit" aria-labelledby="first-visit-heading">
      <div className="first-visit-brand">
        <img className="training-brand-wordmark" src="./brand/trainyobrain-wordmark.svg" width="252" height="32" alt="TrainYoBrain" />
        <span>Learning arcade</span>
      </div>
      <div className="first-visit-content">
        <div className="first-visit-intro">
          <div className="first-visit-art" aria-hidden="true">
            <PlayerBadge className="first-visit-mascot" player={{ look: look ?? 0 }} />
            <span>3</span><span>A</span><span>+</span>
          </div>
          <h2 id="first-visit-heading">Better, Faster, Smarter</h2>
        </div>
        <form className="first-visit-form" onSubmit={submit}>
          <label htmlFor="first-visit-name">Player name <small>(optional)</small></label>
          <input id="first-visit-name" ref={nameInput} value={name} onChange={(event) => setName(event.target.value)}
            maxLength={nameLimit * 3} placeholder="Type a nickname" autoComplete="off" />
          <div className="first-visit-names" role="group" aria-label="Suggested nicknames">
            {names.map((suggestion) => (
              <button type="button" key={suggestion} onClick={() => {
                setName(suggestion);
                nameInput.current?.focus();
              }}>{suggestion}</button>
            ))}
          </div>
          <fieldset>
            <legend>Headband color <small>(optional)</small></legend>
            <div className="first-visit-looks">
              {looks.map(({ label, symbol }, index) => (
                <button type="button" key={symbol} aria-label={label} aria-pressed={look === index}
                  onClick={() => setLook(look === index ? undefined : index)}>
                  <PlayerBadge player={{ look: index }} />
                </button>
              ))}
            </div>
          </fieldset>
          <label htmlFor="first-visit-grade">Grade <small>(optional)</small></label>
          <select id="first-visit-grade" value={grade ?? ''} aria-describedby="first-visit-help" onChange={(event) => {
            const value = event.target.value;
            setGrade(isGrade(value) ? value : undefined);
          }}>
            <option value="">Choose a grade</option>
            {grades.map((option) => <option key={option}>{option}</option>)}
          </select>
          <p id="first-visit-help">Grade helps us suggest starter games. No account needed. Names, grades and records stay in this browser.</p>
          {error && <p role="alert">{error}</p>}
          <div className="first-visit-actions">
            <button className="primary" type="submit">Let's play</button>
            <button className="first-visit-skip" type="button" onClick={() => {
              if (!submitting.current) finish();
            }}>Skip for now</button>
          </div>
        </form>
      </div>
    </section>
  );
}
