import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Board } from './Board.tsx';
import { TrainingHome } from './TrainingHome.tsx';
import { ArcadeStats } from './ArcadeStats.tsx';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { PersonalBest } from './ArcadeCelebration.tsx';
import { GridSettings, SoundToggle } from './GameSettings.tsx';
import { GameWithRules, useGameClock, useGamePaused } from './GameRules.tsx';
import { TenFrame } from './TenFrame.tsx';
import { NumberBonds } from './NumberBonds.tsx';
import { Quicksum } from './Quicksum.tsx';
import { NumberOptions } from './NumberOptions.tsx';
import { generateBoard, levels, modes } from './board.ts';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, isInGameViewport } from './focus.ts';
import { clearSelection, createGame, findGroup, groupTotal, selectTile, submitAnswer, undoGroup } from './game.ts';
import {
  readProfile,
  recordAnswer,
  recordBoard,
  saveProfile,
  saveSoundPreference,
  timeCategory,
  type Preferences,
  type Records,
} from './profile.ts';
import { beatsBest, clock, secondsLabel, timeSince } from './timing.ts';
import { bestLabel } from './players.ts';
import './game.css';

function newBoard(prefs: Preferences) {
  return createGame(generateBoard(prefs.level, prefs.mode), levels[prefs.level].target);
}

function isNumberMenuOpen(select: HTMLSelectElement) {
  return CSS.supports('selector(:open)') && select.matches(':open');
}

function GridSum({ arcade, initialSettings, onSoundChange }: {
  arcade?: ArcadePlay<Preferences>;
  initialSettings?: Preferences;
  onSoundChange?: (sound: boolean) => void;
}) {
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const [profile] = useState(readProfile);
  const [prefs, setPrefs] = useState(arcade?.settings ?? initialSettings ?? profile.preferences);
  const [records, setRecords] = useState(profile.records);
  const [game, setGame] = useState(() => newBoard(prefs));
  const [boardVersion, setBoardVersion] = useState(0);
  const [hint, setHint] = useState<number[]>([]);
  const [showCollected, setShowCollected] = useState(false);
  const [answer, setAnswer] = useState('');
  const [incorrectAnswer, setIncorrectAnswer] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [storageWarning, setStorageWarning] = useState(profile.warning);
  const [audioWarning, setAudioWarning] = useState('');
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [newBest, setNewBest] = useState<number | null>(null);
  const answerStart = useRef<number | null>(null);
  const keyboardStep = useRef(false);
  const pendingAnswer = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const answerPanelRef = useRef<HTMLDivElement>(null);
  const revealAnswer = useRef(false);
  const newRef = useRef<HTMLButtonElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const pendingFocus = useRef<'tile' | 'group' | 'actions' | 'feedback' | 'advance' | null>(arcade || initialSettings ? 'tile' : null);

  const selected = game.selected.map((index) => game.tiles[index]);
  const complete = game.phase === 'finished';
  const best = records.best[timeCategory(prefs, 'board')];
  const bestTotal = records.best[timeCategory(prefs, 'total')];
  const maximumAnswer = levels[prefs.level].size ** 2 * levels[prefs.level].max;

  useEffect(() => {
    return () => {
      const context = audio.current;
      audio.current = null;
      if (context && context.state !== 'closed') {
        void context.close().catch((error: unknown) => console.warn('Could not close GridSum audio.', error));
      }
    };
  }, []);

  useEffect(() => {
    if (started === null || complete) return;
    const timer = window.setInterval(() => setElapsed(timeSince(started, gameNow())), 250);
    return () => window.clearInterval(timer);
  }, [complete, started, gameNow]);

  useEffect(() => {
    if (paused || !complete || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      if (document.activeElement === answerPanelRef.current) pendingFocus.current = 'advance';
      start(prefs);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [paused, complete, prefs, arcade?.finished]);

  const inArcade = Boolean(arcade);
  useLayoutEffect(() => {
    if (inArcade) setStarted(gameNow());
  }, [boardVersion, inArcade, gameNow]);

  useLayoutEffect(() => {
    const panel = answerPanelRef.current;
    if (revealAnswer.current && panel && !isInGameViewport(panel.querySelector('select'))) {
      panel.scrollIntoView({ block: 'nearest' });
    }
    revealAnswer.current = false;
    const board = boardRef.current;
    const tile = board?.querySelector<HTMLButtonElement>('button[tabindex="0"]');
    if (pendingFocus.current === 'tile') focusGameControl(tile);
    if (pendingFocus.current === 'advance' && isInGameViewport(tile)) tile.focus({ preventScroll: true });
    if (pendingFocus.current === 'group' || pendingFocus.current === 'actions') {
      const visible = isInGameViewport(tile)
        ? tile
        : Array.from(board?.querySelectorAll<HTMLButtonElement>('button[data-tile]') ?? []).find(isInGameViewport);
      const fallback = pendingFocus.current === 'group' ? board : (newRef.current ?? board);
      (visible ?? fallback)?.focus({ preventScroll: true });
    }
    if (pendingFocus.current === 'feedback') panel?.focus({ preventScroll: true });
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
    setBoardVersion((version) => version + 1);
    setPrefs(settings);
    setHint([]);
    setShowCollected(false);
    setFeedback('');
    setAnswer('');
    setIncorrectAnswer(false);
    answerStart.current = null;
    keyboardStep.current = false;
    pendingAnswer.current = null;
    setStarted(null);
    setElapsed(0);
    setNewBest(null);
  }

  function changeBoardSettings(changes: Partial<Preferences>) {
    start({ ...prefs, ...changes });
    persist(changes);
  }

  function changeSound(sound: boolean) {
    setPrefs({ ...prefs, sound, soundChosen: true });
    setStorageWarning(saveSoundPreference(sound));
    onSoundChange?.(sound);
  }

  async function chime(notes: number[]) {
    if (!prefs.sound) return;
    let context: AudioContext | undefined;
    try {
      const activeContext = (audio.current ??= new AudioContext());
      context = activeContext;
      await context.resume();
      if (audio.current !== activeContext) return;
      notes.forEach((note, index) => {
        const when = activeContext.currentTime + 0.1 * index;
        const oscillator = activeContext.createOscillator();
        const gain = activeContext.createGain();
        oscillator.frequency.value = note;
        gain.gain.setValueAtTime(0.001, when);
        gain.gain.exponentialRampToValueAtTime(0.16, when + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, when + 0.17);
        oscillator.connect(gain).connect(activeContext.destination);
        oscillator.start(when);
        oscillator.stop(when + 0.18);
      });
    } catch {
      if (!context || audio.current === context) setAudioWarning('Sound is unavailable in this browser.');
    }
  }

  function pick(index: number) {
    if (started === null) setStarted(gameNow());
    const next = selectTile(game, index);
    setGame(next);
    const collected = next.groups.length > game.groups.length ? next.groups.at(-1) : undefined;
    if (collected) {
      setShowCollected(true);
      setHint([]);
      setFeedback(`Made ${groupTotal(collected)}!`);
      pendingFocus.current = 'group';
      revealAnswer.current = next.phase === 'total';
      void chime([523, 659]);
    } else {
      if (!hint.includes(index)) setHint([]);
      setFeedback('');
    }
  }

  function beginAnswer(now = gameNow()) {
    answerStart.current ??= now;
    if (started === null) setStarted(now);
  }

  function checkAnswer(value: string, focusFeedback: boolean) {
    pendingAnswer.current = null;
    if (complete || value === '') return;
    const next = submitAnswer(game, value);
    const now = gameNow();
    beginAnswer(now);
    if (next === game) {
      setIncorrectAnswer(true);
      return;
    }
    setGame(next);
    setAnswer('');
    setIncorrectAnswer(false);
    const answerTime = timeSince(answerStart.current ?? now, now);
    const recordTime = (latest: Records) => recordAnswer(latest, prefs, 'total', answerTime);
    const quick = answerTime < 10000 ? ' ★ Quick answer!' : '';
    const duration = timeSince(started ?? now, now);
    let personalBest = '';
    if (arcade) arcade.onComplete(duration);
    else {
      const previous = persist({}, (latest) => recordBoard(recordTime(latest), prefs, next.groups.length, duration));
      if (beatsBest(previous.best, timeCategory(prefs, 'board'), duration)) {
        personalBest = ` ★ ${bestLabel()}`;
        setNewBest(duration);
      }
    }
    setElapsed(duration);
    setFeedback(
      `Board: ${clock(duration)} · Final answer: ${secondsLabel(answerTime)}${personalBest}${quick}`,
    );
    if (focusFeedback) pendingFocus.current = 'feedback';
    void chime([523, 659, 784]);
  }

  return (
    <>
      <section
        className="play-area" data-game="grid"
        aria-label="Play"
        onKeyDown={(event) => {
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
        }}
      >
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
        <div className="grid-sum-tools">
          <p className="pace">
            {arcade && best === undefined
              ? 'No time limit.'
              : best !== undefined
              ? `${prefs.timed ? 'Beat your best' : 'Your best'}: ${clock(best)}`
              : prefs.timed
                ? 'Set your first best time!'
                : 'Find your fastest time. No time limit.'}
          </p>
          <SoundToggle enabled={prefs.sound} onChange={changeSound} />
        </div>
        <div className="correct-host correct-grid-host">
        <div className="grid-sum-controls">
          <div className="grid-sum-prompt">
            <div aria-live="polite">
              {game.phase === 'grouping' || selected.length > 0 ? (
                <strong>
                  {selected.length > levels[prefs.level].size
                    ? `${selected.length} tiles selected`
                    : selected.length
                      ? selected.join(' + ')
                      : `Find ${game.target}s to lock in`}
                </strong>
              ) : complete ? (
                <strong>You did it!</strong>
              ) : (
                <strong>Grand total?</strong>
              )}
              {feedback && <p>{feedback}</p>}
            </div>
            <div className="answer-status" role="status">
              {incorrectAnswer && <span key={answer}>Try adding again.</span>}
            </div>
          </div>
          <div
            className="answer"
            role="group"
            aria-label="Board total"
            ref={answerPanelRef}
            tabIndex={-1}
            data-ready={game.phase === 'total'}
          >
            <label htmlFor="grid-total">Total</label>
            <select
              id="grid-total"
              aria-invalid={incorrectAnswer || undefined}
              value={answer}
              disabled={complete}
              onFocus={() => beginAnswer()}
              onPointerDown={() => { keyboardStep.current = false; }}
              onKeyDown={(event) => {
                keyboardStep.current = false;
                if (isNumberMenuOpen(event.currentTarget)) return;
                if (event.key === 'Enter' && pendingAnswer.current !== null) {
                  event.preventDefault();
                  if (!event.repeat) checkAnswer(pendingAnswer.current, true);
                } else if (!event.altKey && !event.ctrlKey && !event.metaKey) {
                  // Closed native selects change value as the player moves through options.
                  keyboardStep.current = /^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down)|[0-9])$/.test(event.key);
                }
              }}
              onKeyUp={() => { keyboardStep.current = false; }}
              onClick={(event) => {
                // Native popup confirmation can click the select without changing its value.
                if (pendingAnswer.current !== null && CSS.supports('selector(:open)') && !isNumberMenuOpen(event.currentTarget)) {
                  checkAnswer(pendingAnswer.current, true);
                }
              }}
              onChange={(event) => {
                const { value } = event.currentTarget;
                setAnswer(value);
                setIncorrectAnswer(false);
                if (keyboardStep.current) pendingAnswer.current = value || null;
                else checkAnswer(value, document.activeElement === event.currentTarget);
              }}
              onBlur={(event) => {
                keyboardStep.current = false;
                if (pendingAnswer.current !== null) {
                  const destination = event.relatedTarget;
                  if (destination?.matches('.rules-trigger')) return;
                  const restoreFocus = !destination || (
                    destination !== newRef.current && destination.matches('[data-tile], .sum-note, .actions button')
                  );
                  checkAnswer(pendingAnswer.current, restoreFocus);
                }
              }}
            >
              <option value="">Choose</option>
              <NumberOptions min={0} max={maximumAnswer} />
            </select>
          </div>
        </div>
        <div className="board-wrap">
          <Board
            key={boardVersion}
            game={game}
            size={levels[prefs.level].size}
            hint={hint}
            latest={showCollected ? (game.groups.at(-1) ?? []) : []}
            boardRef={boardRef}
            onSelect={pick}
          />
          {complete && newBest !== null && <PersonalBest time={clock(newBest)} />}
        </div>
          {complete && newBest === null && <CorrectCelebration board="grid" />}
        </div>
        <div className="actions" role="group" aria-label="Game actions">
          <button
            type="button"
            disabled={game.phase !== 'grouping'}
            onClick={() => {
              if (started === null) setStarted(gameNow());
              setGame(clearSelection(game));
              const combination = findGroup(game.tiles, game.target);
              setHint(combination ?? []);
              setFeedback(
                combination
                  ? `Hint: ${combination.map((tile) => game.tiles[tile]).join(' + ')}`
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
              pendingFocus.current = 'actions';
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
              pendingFocus.current = 'actions';
              setGame(undoGroup(game));
              setHint([]);
              setShowCollected(false);
              setFeedback('Last group put back.');
            }}
          >
            Undo
          </button>
          {!arcade && <button type="button" className="primary" ref={newRef} onClick={() => start(prefs, true)}>
            New game
          </button>}
        </div>
      </section>

      <aside className="side">
        <section className="score card" aria-label="Progress">
          <h2>Group bank</h2>
          <div className="tokens" role="list" aria-label="Completed groups">
            {game.groups.map((group, index) => (
              <div className="completed-group" role="listitem" data-group={index + 1} key={index}>
                <span className="group-label">Group {index + 1}</span>
                <strong>
                  {group.map(({ value }) => value).join(' + ')} = {groupTotal(group)}
                </strong>
              </div>
            ))}
            {!game.groups.length && <span className="bank-empty">No groups yet.</span>}
          </div>
        </section>

        {!arcade && <details className="card">
          <summary>Game settings</summary>
          <div className="settings">
            <GridSettings value={prefs} onChange={changeBoardSettings} />
          </div>
        </details>}
        {audioWarning && <p role="status">{audioWarning}</p>}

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
              <dt>Fastest grand-total answer</dt>
              <dd>{bestTotal === undefined ? '—' : secondsLabel(bestTotal)}</dd>
            </div>
          </dl>
        </details>
        <details className="card help">
          <summary>How to play</summary>
          <p>
            Pick tiles anywhere on the board to make {game.target} or a multiple of it. Used tiles stay dimmed and share
            their group's color and label.
          </p>
          <p>
            Use the optional boxes on the right and bottom to pick row and column sums. Pick the total of the original
            board whenever you are ready. A correct answer starts the next board.
          </p>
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

const params = new URLSearchParams(location.search);
const exercise = params.get('game');
const showStats = params.get('view') === 'stats';
const selected = ([
  { id: 'grid-sum', game: 'grid', name: 'GridSum', Game: GridSum },
  { id: 'ten-frame', game: 'frame', name: 'Ten Frame', Game: TenFrame },
  { id: 'number-bonds', game: 'bonds', name: 'Number Bonds', Game: NumberBonds },
  { id: 'quicksum', game: 'quicksum', name: 'Quicksum', Game: Quicksum },
] as const).find(({ id }) => id === exercise);
function markCurrentGame(id?: string) {
  const nav = document.querySelector<HTMLElement>('.game-nav')!;
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
  nav.querySelector(`a[href="${id ? `?game=${id}` : './'}"]`)?.setAttribute('aria-current', 'page');
}
if (showStats) {
  document.title = `Arcade Stats · ${document.title}`;
  document.querySelector('.game-nav [aria-current]')?.removeAttribute('aria-current');
} else if (selected) {
  document.querySelector('h1')!.textContent = `TrainYoBrain · ${selected.name}`;
  document.title = `${selected.name} · ${document.title}`;
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', `${selected.name} · TrainYoBrain`);
  markCurrentGame(selected.id);
}
const nav = document.querySelector<HTMLElement>('.game-nav')!;
nav.id = 'trainyobrain-nav';
const toggle = document.createElement('button');
toggle.type = 'button';
toggle.className = 'lobby-nav-toggle';
toggle.textContent = 'Games';
toggle.setAttribute('aria-controls', nav.id);
toggle.setAttribute('aria-expanded', 'false');
toggle.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') === 'false'));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  }
});
document.querySelector('h1')!.after(toggle);
const Game = selected?.Game;
createRoot(document.getElementById('play')!).render(
  showStats ? <ArcadeStats /> : selected && Game ? (
    <GameWithRules game={selected.game}><Game /></GameWithRules>
  ) : <TrainingHome GridSum={GridSum} onActiveGame={markCurrentGame} />,
);
