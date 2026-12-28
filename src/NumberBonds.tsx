import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback } from './RetryFeedback.tsx';
import { PersonalBest } from './ArcadeCelebration.tsx';
import { BondSettings as BondSettingsFields } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import {
  bondCategory,
  bondSettingsError,
  generateBonds,
  petalGeometry,
  readBondProfile,
  recordBond,
  selectBondTile,
  updateBondProfile,
  validBondSettings,
  type BondRound,
  type BondSettings,
} from './number-bonds.ts';
import { cannotSave } from './storage-warnings.ts';
import { mergeEditedSettings } from './player-settings.ts';
import { advanceDelay, beatsBest, preventRepeatActivation, secondsLabel, timeSince, type BestTimes } from './timing.ts';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { bestLabel } from './players.ts';
import { useGameSettings } from './use-game-settings.ts';

function newRound(values: number[] | undefined): BondRound | null {
  return values ? { values, selected: [], solved: false, retried: false } : null;
}

export function NumberBonds({ arcade, initialSettings }: { arcade?: ArcadePlay<BondSettings>; initialSettings?: BondSettings }) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const settings = arcade?.settings ?? initialSettings;
  const preferences = useGameSettings('bonds');
  const [profile, setProfile] = useState(() => ({ ...readBondProfile(), settings: settings ?? preferences.value }));
  const [draft, setDraft] = useState(profile.settings);
  const savedDraftBase = useRef(profile.settings);
  const [round, setRound] = useState(() => settings ? newRound(generateBonds(profile.settings).values) : null);
  const incorrect = !!round && !round.solved && round.selected.length === 3;
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const started = useRef(0);
  const board = useRef<HTMLDivElement>(null);
  const currentRound = useRef(round);
  const pressedRound = useRef<BondRound | null>(null);
  const advancing = useRef(false);
  const [cursor, setCursor] = useState(0);
  const best = profile.best[bondCategory(profile.settings)];
  const tileCount = profile.settings.tiles;
  const petals = profile.settings.layout === 'petals';
  const columns = tileCount <= 4 ? tileCount : Math.ceil(tileCount / 2);
  const flower = petalGeometry(tileCount);
  const percent = (fraction: number) => `${fraction * 100}%`;
  const boardStyle = petals
    ? { '--petal-size': flower.width, '--petal-length': flower.length, '--flower-center': flower.inner * 1.7 }
    : { '--columns': columns };
  const petalStyle = (index: number) => {
    const angle = (index * 360) / tileCount;
    const radians = (angle * Math.PI) / 180;
    return {
      '--angle': `${angle}deg`,
      left: percent(0.5 + flower.radius * Math.sin(radians)),
      top: percent(0.5 - flower.radius * Math.cos(radians)),
    } as CSSProperties;
  };

  useLayoutEffect(() => {
    currentRound.current = round;
    if (round?.solved) board.current?.focus({ preventScroll: true });
  }, [round]);

  const values = round?.values;
  useLayoutEffect(() => {
    if (!values) return;
    pressedRound.current = null;
    started.current = gameNow();
    setCursor(0);
    if (advancing.current) focusVisibleGameControl(board.current);
    else focusGameControl(board.current?.querySelector<HTMLButtonElement>('button'));
    advancing.current = false;
  }, [values, gameNow]);

  useEffect(() => {
    if (paused || !round?.solved || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      start(profile.settings);
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [paused, round, profile.settings, arcade?.finished]);

  function start(settings: BondSettings) {
    cancel();
    const generated = generateBonds(settings);
    setError(generated.error ?? '');
    setElapsed(0);
    setNewBest(false);
    setRound(newRound(generated.values));
  }

  function persist(solved: BondRound, duration: number) {
    const updateBest = (best: BestTimes) => recordBond(best, profile.settings, solved, duration);
    // After a failed write, this tab's best times hold progress the save is missing.
    const unsaved = profile.warning === cannotSave;
    const result = updateBondProfile(undefined, (latest) => updateBest(unsaved ? profile.best : latest));
    if (result.status === 'unreadable') {
      // Keep playing from memory; never replace an unreadable save with these records.
      setProfile({ ...profile, best: updateBest(profile.best), warning: result.warning });
      return profile.best;
    }
    setProfile({ ...profile, best: result.profile.best, warning: result.status === 'saved' ? '' : cannotSave });
    return unsaved ? profile.best : result.previous;
  }

  function pick(index: number) {
    if (!round || currentRound.current !== round) return;
    const next = selectBondTile(round, index);
    if (next === round) return;
    currentRound.current = next;
    setRound(next);
    const tile = round.selected.includes(index) ? 'deselect' : next.selected.length;
    if (next.solved) {
      const duration = timeSince(started.current, gameNow());
      setElapsed(duration);
      practiceComplete?.();
      if (arcade) {
        arcade.onComplete(duration);
        play('correct', { tile });
      } else {
        const previous = persist(next, duration);
        const best = !next.retried && beatsBest(previous, bondCategory(profile.settings), duration);
        setNewBest(best);
        play(best ? 'best' : 'correct', { tile });
      }
    } else play(next.selected.length === 3 ? 'retry' : 'tile', { tile });
  }

  function applySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validBondSettings(draft)) return;
    let applied = draft;
    if (!bondSettingsError(draft)) {
      const warning = preferences.save((latest) => {
        applied = mergeEditedSettings(latest, savedDraftBase.current, draft);
        return applied;
      });
      if (warning) applied = draft;
      else savedDraftBase.current = applied;
    }
    setDraft(applied);
    setProfile({ ...profile, settings: applied });
    start(applied);
  }

  return (
    <>
      <section
        className="play-area number-bonds" data-game="bonds"
        aria-labelledby="bond-prompt"
        onKeyDown={preventRepeatActivation}
      >
        <div className="game-prompt">
          <h2 id="bond-prompt">Find the three-number bond</h2>
          <GameSoundToggle />
        </div>
        {!arcade && <p className="pace">
          {best === undefined ? 'Set your first best time!' : `Your best: ${secondsLabel(best)}`}
        </p>}
        <div className="board-wrap">
          <div
            className={`board bond-board correct-host${petals ? ' petal-board' : ''}`}
            role="group"
            aria-label="Number bond tiles"
            data-retry={incorrect || undefined}
            ref={board}
            tabIndex={-1}
            style={boardStyle as CSSProperties}
          >
            {petals && <span className="flower-center" aria-hidden="true" />}
            {round?.values.map((value, index) => (
              <button
                type="button"
                className="tile"
                key={index}
                data-tile={index}
                style={petals ? petalStyle(index) : undefined}
                aria-label={`${value}, tile ${index + 1}`}
                aria-pressed={round.selected.includes(index)}
                disabled={round.solved}
                tabIndex={cursor === index ? 0 : -1}
                onFocus={() => setCursor(index)}
                onKeyDown={(event) => {
                  // Petals go clockwise from the top, so every arrow moves to a neighbouring petal.
                  const step = petals
                    ? { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
                    : {
                        ArrowRight: 1,
                        ArrowLeft: -1,
                        ArrowDown: columns,
                        ArrowUp: -columns,
                      }[event.key];
                  if (!step) return;
                  event.preventDefault();
                  const next = (index + step + round.values.length) % round.values.length;
                  board.current?.querySelector<HTMLButtonElement>(`[data-tile="${next}"]`)?.focus();
                }}
                onPointerDown={() => {
                  pressedRound.current = round;
                }}
                onClick={(event) => {
                  if (event.detail === 0 || pressedRound.current === round) pick(index);
                }}
              >
                {petals ? <span>{value}</span> : value}
              </button>
            ))}
            {round?.solved && !newBest && <CorrectCelebration board={petals ? 'petals' : 'rows'} />}
          </div>
        </div>
        {round?.solved && newBest && <PersonalBest time={secondsLabel(elapsed)} />}
        <div className="frame-feedback" role="status">
          {round?.solved ? (
            <>
              <strong>You found it!</strong>
              <span>
                {[...round.selected.map((i) => round.values[i])]
                  .sort((a, b) => a - b)
                  .map((value, i) => `${i === 0 ? '' : i === 1 ? ' + ' : ' = '}${value}`)
                  .join('')}
              </span>
              <span>
                {secondsLabel(elapsed)}
                {!round.retried && elapsed < 3000 ? ' ★ Quick answer!' : ''}
                {newBest ? ` ★ ${bestLabel()}` : ''}
              </span>
            </>
          ) : incorrect ? (
            <RetryFeedback />
          ) : round ? (
            `${round.selected.length} of 3 selected`
          ) : (
            ''
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {!arcade && <button type="button" className="primary frame-next" onClick={() => start(profile.settings)}>
          {round ? 'New game' : 'Start'}
        </button>}
      </section>
      <aside className="side">
        {!arcade && <details className="card">
          <summary>Game settings</summary>
          <form className="settings" onSubmit={applySettings}>
            <BondSettingsFields value={draft} onChange={setDraft} />
            <button type="submit" disabled={!validBondSettings(draft)}>
              Apply settings
            </button>
          </form>
        </details>}
        <details className="card">
          <summary>My records</summary>
          <dl className="records">
            <div>
              <dt>
                {profile.settings.tiles} tiles · up to {profile.settings.maximum}
              </dt>
              <dd>{best === undefined ? '—' : secondsLabel(best)}</dd>
            </div>
          </dl>
        </details>
        {(profile.warning || preferences.warning) && <p role="status">{profile.warning || preferences.warning}</p>}
      </aside>
    </>
  );
}
