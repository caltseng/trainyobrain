import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Board } from './Board.tsx';
import { TenFrame } from './TenFrame.tsx';
import { findCombination, generateBoard, levels, modes, type Level, type Mode } from './board.ts';
import { clearSelection, createGame, groupedTotal, selectTile, submitAnswer, sum, undoGroup } from './game.ts';
import {
  readProfile,
  recordAnswer,
  recordBoard,
  saveProfile,
  timeCategory,
  type Preferences,
  type Records,
} from './profile.ts';
import { clock, secondsLabel, timeSince } from './timing.ts';
import './game.css';

function newBoard(prefs: Preferences) {
  return createGame(generateBoard(prefs.level, prefs.mode), levels[prefs.level].target);
}

function App() {
  const [profile] = useState(readProfile);
  const [prefs, setPrefs] = useState(profile.preferences);
  const [records, setRecords] = useState(profile.records);
  const [game, setGame] = useState(() => newBoard(prefs));
  const [hint, setHint] = useState<number[]>([]);
  const [showCollected, setShowCollected] = useState(false);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [storageWarning, setStorageWarning] = useState(profile.warning);
  const [audioWarning, setAudioWarning] = useState('');
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const answerStart = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const pendingFocus = useRef<'tile' | 'answer' | 'new' | null>(null);

  const selected = game.selected.map((index) => game.tiles[index]);
  const selectedSum = sum(selected);
  const remaining = game.tiles.filter((value) => value !== null);
  const total = groupedTotal(game);
  const complete = game.phase === 'finished';
  const best = records.best[timeCategory(prefs, 'board')];
  const bestLeftovers = records.best[timeCategory(prefs, 'leftovers')];
  const bestTotal = records.best[timeCategory(prefs, 'total')];

  useEffect(() => {
    if (started === null || complete) return;
    const timer = window.setInterval(() => setElapsed(timeSince(started)), 250);
    return () => window.clearInterval(timer);
  }, [complete, started]);

  useLayoutEffect(() => {
    if (pendingFocus.current === 'tile')
      boardRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    if (pendingFocus.current === 'answer') {
      answerStart.current = performance.now();
      answerRef.current?.focus();
    }
    if (pendingFocus.current === 'new') newRef.current?.focus();
    pendingFocus.current = null;
  }, [game]);

  function persist(changes: Partial<Preferences>, updateRecords = (latest: Records) => latest) {
    const saved = readProfile();
    const previous = storageWarning || saved.warning ? { preferences: prefs, records } : saved;
    const updated = updateRecords(previous.records);
    setRecords(updated);
    const savedChanges = saveProfile({ ...previous.preferences, ...changes }, updated);
    setStorageWarning(savedChanges ? '' : 'This browser cannot save your progress.');
    return previous.records;
  }

  function start(settings: Preferences, focusBoard = false) {
    if (focusBoard) pendingFocus.current = 'tile';
    setGame(newBoard(settings));
    setPrefs(settings);
    setHint([]);
    setShowCollected(false);
    setFeedback('');
    setAnswer('');
    setStarted(null);
    setElapsed(0);
  }

  function changeBoardSettings(changes: Partial<Preferences>) {
    start({ ...prefs, ...changes });
    persist(changes);
  }

  async function chime(notes: number[]) {
    if (!prefs.sound) return;
    try {
      const context = (audio.current ??= new AudioContext());
      await context.resume();
      notes.forEach((note, index) => {
        const when = context.currentTime + 0.1 * index;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = note;
        gain.gain.setValueAtTime(0.001, when);
        gain.gain.exponentialRampToValueAtTime(0.16, when + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, when + 0.17);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(when);
        oscillator.stop(when + 0.18);
      });
    } catch {
      setAudioWarning('Sound is unavailable in this browser.');
    }
  }

  function pick(index: number) {
    if (started === null) setStarted(performance.now());
    const next = selectTile(game, index);
    setGame(next);
    if (next.groups.length > game.groups.length) {
      setShowCollected(true);
      setHint([]);
      setFeedback(next.phase === 'grouping' ? `Nice! You made ${game.target}.` : 'No more groups fit.');
      pendingFocus.current = next.phase === 'grouping' ? 'tile' : 'answer';
      void chime([523, 659]);
    } else {
      if (!hint.includes(index)) setHint([]);
      setFeedback('');
    }
  }

  function handleAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (game.phase !== 'leftovers' && game.phase !== 'total') return;
    const next = submitAnswer(game, answer);
    if (next === game) {
      setFeedback('Not quite. Try adding again.');
      answerRef.current?.select();
      return;
    }
    setGame(next);
    setAnswer('');
    const now = performance.now();
    const answerTime = timeSince(answerStart.current, now);
    const split = game.phase;
    const recordTime = (latest: Records) => recordAnswer(latest, prefs, split, answerTime);
    const quick = answerTime < 10000 ? ' ★ Quick answer!' : '';
    if (next.phase === 'finished') {
      const duration = timeSince(started ?? now, now);
      const previous = persist({}, (latest) => recordBoard(recordTime(latest), prefs, next.groups.length, duration));
      const previousBest = previous.best[timeCategory(prefs, 'board')];
      setElapsed(duration);
      const personalBest = previousBest === undefined || duration < previousBest ? ' ★ Personal best!' : '';
      setFeedback(
        `Board solved in ${clock(duration)}!${personalBest} Final answer took ${secondsLabel(answerTime)}.${quick}`,
      );
      pendingFocus.current = 'new';
      void chime([523, 659, 784]);
    } else {
      persist({}, recordTime);
      setFeedback(`Leftovers solved in ${secondsLabel(answerTime)}.${quick}`);
      pendingFocus.current = 'answer';
    }
  }

  return (
    <>
      <section className="play-area" aria-label="Play">
        <div className="board-heading">
          <span>
            {levels[prefs.level].label} <span aria-hidden="true">·</span> {modes[prefs.mode]}
          </span>
          <div className="speed" data-challenge={prefs.timed}>
            <span>{prefs.timed ? 'Challenge' : 'Time'}</span>
            <time role="timer" aria-label="Elapsed time">
              {clock(elapsed)}
            </time>
          </div>
        </div>
        <p className="pace">
          {best !== undefined
            ? `${prefs.timed ? 'Beat your best' : 'Your best'}: ${clock(best)}`
            : prefs.timed
              ? 'Set your first best time!'
              : 'Find your fastest time. No time limit.'}
        </p>
        <div className="equation" data-over={selectedSum > game.target} aria-live="polite">
          {game.phase === 'grouping' ? (
            <>
              <strong>
                {selected.length ? `${selected.join(' + ')} = ${selectedSum}` : `Pick tiles to make ${game.target}`}
              </strong>
              <p>
                {selectedSum > game.target
                  ? 'A little too high. Tap a selected tile to take it back.'
                  : feedback || '\u00a0'}
              </p>
            </>
          ) : complete ? (
            <>
              <strong>
                {total} + {sum(remaining)} = {total + sum(remaining)}
              </strong>
              <p>{feedback}</p>
            </>
          ) : (
            <>
              <strong>
                {game.phase === 'leftovers' ? `${remaining.join(' + ')} = ?` : `${total} + ${sum(remaining)} = ?`}
              </strong>
              <p>{feedback || '\u00a0'}</p>
            </>
          )}
        </div>
        <div className="board-wrap">
          <Board
            game={game}
            size={levels[prefs.level].size}
            hint={hint}
            latest={showCollected ? (game.groups.at(-1) ?? []) : []}
            boardRef={boardRef}
            onSelect={pick}
          />
          {complete && (
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 24 }, (_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
          )}
        </div>
        {(game.phase === 'leftovers' || game.phase === 'total') && (
          <form className="answer" onSubmit={handleAnswer}>
            <label htmlFor="answer">
              {game.phase === 'leftovers' ? 'Add the leftover tiles' : 'What is the grand total?'}
            </label>
            <div className="answer-row">
              <input
                id="answer"
                ref={answerRef}
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                value={answer}
                onChange={(event) => {
                  setAnswer(event.target.value);
                  setFeedback('');
                }}
              />
              <button type="submit" className="primary">
                Check
              </button>
            </div>
          </form>
        )}
        <div className="actions" role="group" aria-label="Game actions">
          <button
            type="button"
            disabled={game.phase !== 'grouping'}
            onClick={() => {
              if (started === null) setStarted(performance.now());
              setGame(clearSelection(game));
              const combination = findCombination(game.tiles, game.target);
              setHint(combination ?? []);
              setFeedback(
                combination
                  ? `Try the outlined tiles: ${combination.map((tile) => game.tiles[tile]).join(' + ')}.`
                  : 'No groups fit.',
              );
            }}
          >
            Hint
          </button>
          <button
            type="button"
            disabled={!game.selected.length}
            onClick={() => {
              pendingFocus.current = 'tile';
              setGame(clearSelection(game));
              setHint([]);
              setFeedback('');
            }}
          >
            Clear
          </button>
          <button
            type="button"
            disabled={complete || !game.groups.length}
            onClick={() => {
              pendingFocus.current = 'tile';
              setGame(undoGroup(game));
              setHint([]);
              setShowCollected(false);
              setAnswer('');
              setFeedback('Last group put back.');
            }}
          >
            Undo
          </button>
          <button type="button" className="primary" ref={newRef} onClick={() => start(prefs, true)}>
            New game
          </button>
        </div>
      </section>

      <aside className="side">
        <section className="score card" aria-label="Progress">
          <h2>{game.target === 10 ? 'Ten' : 'Twenty'} bank</h2>
          <div className="tokens" aria-hidden="true">
            {game.groups.map((_, index) => (
              <span className="token" key={index}>
                {game.target}
              </span>
            ))}
            {!game.groups.length && <span className="bank-empty">Make a group to fill your bank.</span>}
          </div>
          <p className="bank" aria-label="Grouped total">
            <strong>{total}</strong> <span>banked</span>
          </p>
          <dl className="stats">
            <div>
              <dt>Selected</dt>
              <dd>{selectedSum}</dd>
            </div>
            <div>
              <dt>Groups</dt>
              <dd>{game.groups.length}</dd>
            </div>
            <div>
              <dt>Tiles left</dt>
              <dd>{remaining.length}</dd>
            </div>
          </dl>
        </section>

        <details className="card">
          <summary>Game settings</summary>
          <div className="settings">
            <label>
              Difficulty{' '}
              <select
                value={prefs.level}
                onChange={(event) => changeBoardSettings({ level: event.target.value as Level })}
              >
                {Object.entries(levels).map(([id, level]) => (
                  <option key={id} value={id}>
                    {level.label} ({level.size}×{level.size})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Board mode{' '}
              <select
                value={prefs.mode}
                onChange={(event) => changeBoardSettings({ mode: event.target.value as Mode })}
              >
                {Object.entries(modes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Play style{' '}
              <select
                value={prefs.timed ? 'timed' : 'practice'}
                onChange={(event) => changeBoardSettings({ timed: event.target.value === 'timed' })}
              >
                <option value="practice">Practice</option>
                <option value="timed">Timed challenge</option>
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={prefs.sound}
                onChange={(event) => {
                  const sound = event.target.checked;
                  setPrefs({ ...prefs, sound });
                  persist({ sound });
                }}
              />{' '}
              Sound effects
            </label>
            {audioWarning && <p role="status">{audioWarning}</p>}
          </div>
        </details>

        <details className="card">
          <summary>My records</summary>
          <dl className="records">
            <div>
              <dt>Boards solved</dt>
              <dd>{records.boards}</dd>
            </div>
            <div>
              <dt>Groups made on solved boards</dt>
              <dd>{records.groups}</dd>
            </div>
            <div>
              <dt>Fastest board</dt>
              <dd>{best === undefined ? '—' : clock(best)}</dd>
            </div>
            <div>
              <dt>Fastest leftovers answer</dt>
              <dd>{bestLeftovers === undefined ? '—' : secondsLabel(bestLeftovers)}</dd>
            </div>
            <div>
              <dt>Fastest grand-total answer</dt>
              <dd>{bestTotal === undefined ? '—' : secondsLabel(bestTotal)}</dd>
            </div>
          </dl>
        </details>
        <details className="card help">
          <summary>How to play</summary>
          <p>Pick tiles anywhere on the board to make {game.target}. A full group goes into your bank.</p>
          <p>When no more groups fit, add the leftovers. Then add that sum to your banked total.</p>
          <p>
            Use Left and Right to move through all remaining tiles, or Up and Down to stay in a column. Press Space or
            Enter to pick. Hint clears your picks and outlines a group.
          </p>
        </details>
        {storageWarning && <p role="status">{storageWarning}</p>}
      </aside>
    </>
  );
}

const tenFrame = new URLSearchParams(location.search).get('game') === 'ten-frame';
if (tenFrame) {
  document.querySelector('h1')!.textContent = 'TrainYoBrain · Ten Frame';
  document.title = document.title.replace('Make 10!', 'Ten Frame');
  document.querySelector('.game-nav [aria-current]')!.removeAttribute('aria-current');
  document.querySelector('.game-nav [href="?game=ten-frame"]')!.setAttribute('aria-current', 'page');
}
createRoot(document.getElementById('play')!).render(tenFrame ? <TenFrame /> : <App />);
