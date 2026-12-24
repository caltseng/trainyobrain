import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { PersonalBest } from './ArcadeCelebration.tsx';
import { BondSettings as BondSettingsFields } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import {
  bondCategory,
  generateBonds,
  petalGeometry,
  readBondProfile,
  recordBond,
  saveBondProfile,
  selectBondTile,
  type BondRound,
  type BondSettings,
} from './number-bonds.ts';
import { beatsBest, secondsLabel, timeSince } from './timing.ts';
import { useGameClock, useGamePaused } from './GameRules.tsx';
import { bestLabel } from './players.ts';

function newRound(values: number[] | undefined): BondRound | null {
  return values ? { values, selected: [], solved: false, retried: false } : null;
}

export function NumberBonds({ arcade, initialSettings }: { arcade?: ArcadePlay<BondSettings>; initialSettings?: BondSettings }) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const settings = arcade?.settings ?? initialSettings;
  const [profile, setProfile] = useState(() => {
    const saved = readBondProfile();
    return settings ? { ...saved, settings } : saved;
  });
  const [draft, setDraft] = useState(profile.settings);
  const [round, setRound] = useState(() => settings ? newRound(generateBonds(profile.settings).values) : null);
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
    }, 900);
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

  function persist(settings: BondSettings, solved?: BondRound, duration = 0) {
    const saved = readBondProfile();
    const latest = profile.warning || saved.warning ? profile : saved;
    const next = { settings, best: solved ? recordBond(latest.best, settings, solved, duration) : latest.best };
    const warning = saveBondProfile(next) ? '' : 'This browser cannot save your progress.';
    setProfile({ ...next, warning });
    return latest.best;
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
      if (arcade) {
        arcade.onComplete(duration);
        play('correct', { tile });
      } else {
        const previous = persist(profile.settings, next, duration);
        const best = !next.retried && beatsBest(previous, bondCategory(profile.settings), duration);
        setNewBest(best);
        play(best ? 'best' : 'correct', { tile });
      }
    } else play(next.selected.length === 3 ? 'retry' : 'tile', { tile });
  }

  function applySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!Number.isInteger(draft.maximum) || draft.maximum < 3 || draft.maximum > 100) return;
    persist(draft);
    start(draft);
  }

  return (
    <>
      <section
        className="play-area number-bonds" data-game="bonds"
        aria-labelledby="bond-prompt"
        onKeyDown={(event) => {
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
        }}
      >
        <div className="game-prompt">
          <h2 id="bond-prompt">Find the three-number bond</h2>
          <GameSoundToggle />
        </div>
        {!arcade && <p className="pace">
          {best === undefined ? 'No time limit. Set your first best time!' : `Your best: ${secondsLabel(best)}`}
        </p>}
        <div className="board-wrap">
          <div
            className={`board bond-board correct-host${petals ? ' petal-board' : ''}`}
            role="group"
            aria-label="Number bond tiles"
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
          ) : round?.selected.length === 3 ? (
            <span className="try-again">Not quite. Tap a selected tile to change it, or pick three again.</span>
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
            <button type="submit" disabled={!Number.isInteger(draft.maximum) || draft.maximum < 3 || draft.maximum > 100}>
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
        <details className="card help">
          <summary>How to play</summary>
          <p>Pick three tiles in any order: one number plus another must equal the third. There is exactly one bond.</p>
          <p>
            Numbers are different and range from 1 to your maximum. Choose 3–8 tiles and a maximum from 3–100. Some
            small maximums cannot fit enough tiles with just one bond; the game will explain what to change.
          </p>
          <p>
            Tap again to deselect. After a wrong trio, change a tile or start a fresh trio with an unselected tile. Use
            arrow keys to move and Space or Enter to select. Layout shows the tiles in Rows or as Petals around a
            flower; in Petals, the arrows go around the flower.
          </p>
          <p>
            A correct selection celebrates and automatically starts the next problem. There is no Next click. Timing
            starts when the tiles appear and excludes the celebration. First-try records are saved on this device,
            separately for each tile count and maximum, and shared by both layouts. Under three seconds earns a star!
          </p>
        </details>
        {profile.warning && <p role="status">{profile.warning}</p>}
      </aside>
    </>
  );
}
