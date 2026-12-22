import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Celebration } from './Celebration.tsx';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import {
  bondCategory,
  generateBonds,
  readBondProfile,
  recordBond,
  saveBondProfile,
  selectBondTile,
  type BondRound,
  type BondSettings,
} from './number-bonds.ts';
import { secondsLabel, timeSince } from './timing.ts';

export function NumberBonds() {
  const [profile, setProfile] = useState(readBondProfile);
  const [draft, setDraft] = useState(profile.settings);
  const [round, setRound] = useState<BondRound | null>(null);
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  const board = useRef<HTMLDivElement>(null);
  const currentRound = useRef(round);
  const pressedRound = useRef<BondRound | null>(null);
  const advancing = useRef(false);
  const [cursor, setCursor] = useState(0);
  const best = profile.best[bondCategory(profile.settings)];
  const tileCount = profile.settings.tiles;
  const columns = tileCount <= 4 ? tileCount : Math.ceil(tileCount / 2);

  useLayoutEffect(() => {
    currentRound.current = round;
    if (round?.solved) board.current?.focus({ preventScroll: true });
  }, [round]);

  const values = round?.values;
  useLayoutEffect(() => {
    if (!values) return;
    pressedRound.current = null;
    started.current = performance.now();
    setCursor(0);
    if (advancing.current) focusVisibleGameControl(board.current);
    else focusGameControl(board.current?.querySelector<HTMLButtonElement>('button'));
    advancing.current = false;
  }, [values]);

  useEffect(() => {
    if (!round?.solved) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      start(profile.settings);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [round, profile.settings]);

  function start(settings: BondSettings) {
    const generated = generateBonds(settings);
    setError(generated.error ?? '');
    setElapsed(0);
    setRound(generated.values ? { values: generated.values, selected: [], solved: false, retried: false } : null);
  }

  function persist(settings: BondSettings, solved?: BondRound, duration = 0) {
    const saved = readBondProfile();
    const latest = profile.warning || saved.warning ? profile : saved;
    const next = { settings, best: solved ? recordBond(latest.best, settings, solved, duration) : latest.best };
    const warning = saveBondProfile(next) ? '' : 'This browser cannot save your progress.';
    setProfile({ ...next, warning });
  }

  function pick(index: number) {
    if (!round || currentRound.current !== round) return;
    const next = selectBondTile(round, index);
    if (next === round) return;
    currentRound.current = next;
    setRound(next);
    if (next.solved) {
      const duration = timeSince(started.current);
      setElapsed(duration);
      persist(profile.settings, next, duration);
    }
  }

  function applySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    persist(draft);
    start(draft);
  }

  return (
    <>
      <section
        className="play-area number-bonds"
        aria-labelledby="bond-prompt"
        onKeyDown={(event) => {
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
        }}
      >
        <h2 id="bond-prompt">Find the three-number bond</h2>
        <p className="pace">
          {best === undefined ? 'No time limit. Set your first best time!' : `Your best: ${secondsLabel(best)}`}
        </p>
        <div className="board-wrap">
          <div
            className="board bond-board"
            role="group"
            aria-label="Number bond tiles"
            ref={board}
            tabIndex={-1}
            style={{ '--columns': columns } as CSSProperties}
          >
            {round?.values.map((value, index) => (
              <button
                type="button"
                className="tile"
                key={index}
                data-tile={index}
                aria-label={`${value}, tile ${index + 1}`}
                aria-pressed={round.selected.includes(index)}
                disabled={round.solved}
                tabIndex={cursor === index ? 0 : -1}
                onFocus={() => setCursor(index)}
                onKeyDown={(event) => {
                  const step = {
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
                {value}
              </button>
            ))}
          </div>
          {round?.solved && <Celebration />}
        </div>
        <div className="frame-feedback" role="status">
          {round?.solved ? (
            <>
              <strong className="celebrate">You found it!</strong>
              <span>
                {[...round.selected.map((i) => round.values[i])]
                  .sort((a, b) => a - b)
                  .map((value, i) => `${i === 0 ? '' : i === 1 ? ' + ' : ' = '}${value}`)
                  .join('')}
              </span>
              <span>
                {secondsLabel(elapsed)}
                {!round.retried && elapsed < 3000 ? ' ★ Quick answer!' : ''}
              </span>
            </>
          ) : round?.selected.length === 3 ? (
            'Not quite. Tap a selected tile to change it, or pick three again.'
          ) : round ? (
            `${round.selected.length} of 3 selected`
          ) : (
            ''
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="button" className="primary frame-next" onClick={() => start(profile.settings)}>
          {round ? 'New game' : 'Start'}
        </button>
      </section>
      <aside className="side">
        <details className="card">
          <summary>Game settings</summary>
          <form className="settings" onSubmit={applySettings}>
            <label>
              Tiles to show
              <select
                value={draft.tiles}
                onChange={(event) => setDraft({ ...draft, tiles: Number(event.target.value) })}
              >
                {[3, 4, 5, 6, 7, 8].map((tiles) => (
                  <option key={tiles}>{tiles}</option>
                ))}
              </select>
            </label>
            <label>
              Maximum number
              <input
                type="number"
                min="3"
                max="100"
                step="1"
                required
                value={Number.isNaN(draft.maximum) ? '' : draft.maximum}
                onChange={(event) => setDraft({ ...draft, maximum: event.target.valueAsNumber })}
              />
            </label>
            <button type="submit">Apply settings</button>
          </form>
        </details>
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
            arrow keys to move and Space or Enter to select.
          </p>
          <p>
            A correct selection celebrates and automatically starts the next problem. There is no Next click. Timing
            starts when the tiles appear and excludes the celebration. First-try records are saved on this device,
            separately for each tile count and maximum. Under three seconds earns a star!
          </p>
        </details>
        {profile.warning && <p role="status">{profile.warning}</p>}
      </aside>
    </>
  );
}
