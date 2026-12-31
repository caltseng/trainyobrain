import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Board } from './Board.tsx';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { PersonalBest } from './ArcadeCelebration.tsx';
import { GridSettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { NumberOptions } from './NumberOptions.tsx';
import { generateBoard, levels } from './board.ts';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, isInGameViewport } from './focus.ts';
import { clearSelection, createGame, findGroup, groupedTotal, groupTotal, selectTile, submitAnswer, sum, undoGroup } from './game.ts';
import {
  initialRecords,
  readProfile,
  recordAnswer,
  recordBoard,
  saveBoardProfile,
  trackGridProfileWrite,
  withGridProfileWrite,
  timeCategory,
  type BoardSettings,
  type Records,
} from './profile.ts';
import { advanceDelay, beatsBest, clock, preventRepeatActivation, secondsLabel, timeSince } from './timing.ts';
import { bestLabel, practiceWriteStorage } from './players.ts';
import { createPracticeProgress, mergeBestTimes } from './practice-progress.ts';
import { useGameSettings } from './use-game-settings.ts';

function newBoard(prefs: BoardSettings) {
  return createGame(generateBoard(prefs.level, prefs.mode), levels[prefs.level].target);
}

function isNumberMenuOpen(select: HTMLSelectElement) {
  return CSS.supports('selector(:open)') && select.matches(':open');
}

export function GridSum({ arcade, initialSettings }: {
  arcade?: ArcadePlay<BoardSettings>;
  initialSettings?: BoardSettings;
}) {
  const { prepare, play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const [profile] = useState(readProfile);
  const settings = useGameSettings('grid');
  const [prefs, setPrefs] = useState(arcade?.settings ?? initialSettings ?? settings.value);
  const pendingSettings = useRef<Partial<BoardSettings>>({});
  const [records, setRecords] = useState(profile.records);
  const [saveProgress] = useState(() => {
    const storage = practiceWriteStorage();
    const save = createPracticeProgress(initialRecords, (latest, pending) => ({
      boards: latest.boards + pending.boards,
      groups: latest.groups + pending.groups,
      best: mergeBestTimes(latest.best, pending.best),
    }), (update) => saveBoardProfile({}, update, storage));
    let displayed = profile.records;
    let queue = Promise.resolve();
    return (update: (latest: Records) => Records) => {
      const result = queue.then(async () => {
        const saved = await withGridProfileWrite(() => save(displayed, update)) ?? save(displayed, update, false);
        displayed = saved.records;
        return saved;
      });
      queue = result.then(() => {});
      return result;
    };
  });
  const [game, setGame] = useState(() => newBoard(prefs));
  const [boardVersion, setBoardVersion] = useState(0);
  const round = useRef(0);
  const [hint, setHint] = useState<number[]>([]);
  const [showCollected, setShowCollected] = useState(false);
  const [answer, setAnswer] = useState('');
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<string>(arcade?.onWrongAnswer);
  const [feedback, setPromptMessage] = useState('');
  const [showRetry, setShowRetry] = useState(false);
  const [storageWarning, setStorageWarning] = useState(profile.warning);
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [newBest, setNewBest] = useState<number | null>(null);
  const [lateBest, setLateBest] = useState('');
  const answerStart = useRef<number | null>(null);
  const keyboardStep = useRef(false);
  const pendingAnswer = useRef<string | null>(null);
  const popupRetry = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const answerPanelRef = useRef<HTMLDivElement>(null);
  const revealAnswer = useRef(false);
  const newRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<'tile' | 'group' | 'actions' | 'feedback' | 'advance' | null>(arcade || initialSettings ? 'tile' : null);

  const selected = game.selected.map((index) => game.tiles[index]);
  const complete = game.phase === 'finished';
  const best = records.best[timeCategory(prefs, 'board')];
  const bestTotal = records.best[timeCategory(prefs, 'total')];
  const maximumAnswer = levels[prefs.level].size ** 2 * levels[prefs.level].max;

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
    }, advanceDelay);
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

  function start(settings: BoardSettings, focusBoard = false) {
    round.current++;
    cancel();
    if (focusBoard) pendingFocus.current = 'tile';
    setGame(newBoard(settings));
    setBoardVersion((version) => version + 1);
    setPrefs(settings);
    setHint([]);
    setShowCollected(false);
    setFeedback('');
    setAnswer('');
    clearRetry();
    answerStart.current = null;
    keyboardStep.current = false;
    pendingAnswer.current = null;
    popupRetry.current = null;
    setStarted(null);
    setElapsed(0);
    setNewBest(null);
    setLateBest('');
  }

  function changeBoardSettings(changes: Partial<BoardSettings>) {
    const edits = { ...pendingSettings.current, ...changes };
    let applied = { ...prefs, ...edits };
    const warning = settings.save((latest) => {
      applied = { ...latest, ...edits };
      return applied;
    });
    pendingSettings.current = warning ? edits : {};
    start(warning ? { ...prefs, ...edits } : applied);
  }

  function pick(index: number) {
    const next = selectTile(game, index);
    if (next === game) return;
    if (started === null) setStarted(gameNow());
    setGame(next);
    const collected = next.groups.length > game.groups.length ? next.groups.at(-1) : undefined;
    const tile = game.selected.includes(index) ? 'deselect' : (collected ?? next.selected).length;
    play(collected ? 'group' : 'tile', { tile });
    if (collected) {
      setShowCollected(true);
      setHint([]);
      setFeedback(`Made ${groupTotal(collected)}!`);
      pendingFocus.current = 'group';
      revealAnswer.current = next.phase === 'total';
    } else {
      if (!hint.includes(index)) setHint([]);
      setFeedback('');
    }
  }

  function beginAnswer(now = gameNow()) {
    answerStart.current ??= now;
    if (started === null) setStarted(now);
  }

  function setFeedback(message: string) {
    setPromptMessage(message);
    setShowRetry(false);
  }

  function checkAnswer(value: string, focusFeedback: boolean) {
    pendingAnswer.current = null;
    popupRetry.current = null;
    if (complete || value === '') return;
    const next = submitAnswer(game, value);
    const now = gameNow();
    beginAnswer(now);
    if (arcade) {
      const grouped = game.groups.map(groupTotal);
      const parts = [...grouped, ...game.tiles.filter((tile) => tile !== null)];
      arcade.onAnswer(`What is the board total? ${parts.join(' + ')}`, value, String(sum(game.tiles) + groupedTotal(game)));
    }
    if (next === game) {
      retry(value);
      setShowRetry(true);
      play('retry');
      return;
    }
    setGame(next);
    setAnswer('');
    clearRetry();
    const answerTime = timeSince(answerStart.current ?? now, now);
    const recordTime = (latest: Records) => recordAnswer(latest, prefs, 'total', answerTime);
    const quick = answerTime < 10000 ? ' ★ Quick answer!' : '';
    const duration = timeSince(started ?? now, now);
    const message = `Board: ${clock(duration)} · Final answer: ${secondsLabel(answerTime)}`;
    practiceComplete?.();
    if (arcade) {
      arcade.onComplete(duration);
    } else {
      const finishedRound = round.current;
      setLateBest('');
      trackGridProfileWrite(saveProgress((latest) => recordBoard(recordTime(latest), prefs, next.groups.length, duration)).then((result) => {
        setRecords(result.records);
        setStorageWarning(result.warning);
        const personalBest = beatsBest(result.previous.best, timeCategory(prefs, 'board'), duration);
        if (personalBest) {
          if (round.current === finishedRound) {
            setNewBest(duration);
            setFeedback(`${message} ★ ${bestLabel()}${quick}`);
          } else if (!result.warning && round.current === finishedRound + 1) {
            setLateBest(`${bestLabel()} ${clock(duration)}`);
          }
          if (round.current === finishedRound) play('best');
        }
        return result.warning;
      }));
    }
    play('correct');
    setElapsed(duration);
    setFeedback(`${message}${quick}`);
    if (focusFeedback) pendingFocus.current = 'feedback';
  }

  return (
    <>
      <section
        className="play-area" data-game="grid"
        aria-label="Play"
        onKeyDown={preventRepeatActivation}
      >
        <div className="grid-sum-tools">
          <div className="speed" data-challenge={prefs.timed}>
            <span>{prefs.timed ? 'Challenge' : 'Time'}</span>
            <time role="timer" aria-label="Elapsed time">
              {clock(elapsed)}
            </time>
          </div>
          {(!arcade || best !== undefined) && <p className="pace">
            {best !== undefined
              ? `${prefs.timed ? 'Beat your best' : 'Your best'}: ${clock(best)}`
              : prefs.timed
                ? 'Set your first best time!'
                : 'Find your fastest time.'}
          </p>}
          <GameSoundToggle />
        </div>
        <div className="correct-host correct-grid-host">
        <div className="grid-sum-controls">
          <div className="grid-sum-prompt">
            <div aria-live="polite">
              {selected.length > 0 ? (
                <strong>
                  {selected.length > levels[prefs.level].size
                    ? `${selected.length} tiles selected`
                    : selected.join(' + ')}
                </strong>
              ) : complete ? (
                <strong>You did it!</strong>
              ) : (
                <strong>Add up every tile.</strong>
              )}
              {!(wrongAnswer && showRetry) && (feedback ? (
                <p>{feedback}</p>
              ) : game.phase === 'grouping' && selected.length === 0 ? (
                <p>Lock in {game.target}s to help.</p>
              ) : null)}
            </div>
            <div className="answer-status" role="status">
              {wrongAnswer && showRetry && <RetryFeedback key={wrongAnswer.revision} />}
            </div>
          </div>
          <div
            className="answer"
            role="group"
            aria-label="Board total"
            ref={answerPanelRef}
            tabIndex={-1}
          >
            <label htmlFor="grid-total" className="visually-hidden">Total</label>
            <select
              id="grid-total"
              aria-invalid={!!wrongAnswer || undefined}
              data-retry={!!wrongAnswer || undefined}
              value={answer}
              disabled={complete}
              onFocus={() => beginAnswer()}
              onPointerDown={(event) => {
                keyboardStep.current = false;
                if (!isNumberMenuOpen(event.currentTarget)) popupRetry.current = wrongAnswer?.value ?? null;
                if (event.pointerType === 'mouse') prepare();
              }}
              onPointerUp={prepare}
              onKeyDown={(event) => {
                if (!event.repeat) prepare();
                keyboardStep.current = false;
                if (isNumberMenuOpen(event.currentTarget)) return;
                if (event.key === 'Enter' && pendingAnswer.current !== null) {
                  event.preventDefault();
                  if (!event.repeat) checkAnswer(pendingAnswer.current, true);
                } else if (!event.altKey && !event.ctrlKey && !event.metaKey) {
                  // Closed native selects change value as the player moves through options.
                  keyboardStep.current = /^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down)|[0-9])$/.test(event.key);
                }
                if (!event.defaultPrevented && !event.repeat) {
                  const opensMenu = /^( |Enter|F4)$/.test(event.key) ||
                    (event.altKey && /^(ArrowUp|ArrowDown)$/.test(event.key));
                  popupRetry.current = opensMenu ? (wrongAnswer?.value ?? null) : null;
                }
              }}
              onKeyUp={() => { keyboardStep.current = false; }}
              onClick={(event) => {
                // Native popup confirmation can click the select without changing its value.
                if (CSS.supports('selector(:open)') && !isNumberMenuOpen(event.currentTarget)) {
                  const value = event.currentTarget.value;
                  if (value === pendingAnswer.current || value === popupRetry.current) checkAnswer(value, true);
                  popupRetry.current = null;
                }
              }}
              onChange={(event) => {
                const { value } = event.currentTarget;
                popupRetry.current = null;
                setAnswer(value);
                if (keyboardStep.current || value === '') clearRetry();
                if (keyboardStep.current) pendingAnswer.current = value || null;
                else checkAnswer(value, document.activeElement === event.currentTarget);
              }}
              onBlur={(event) => {
                keyboardStep.current = false;
                popupRetry.current = null;
                if (pendingAnswer.current !== null) {
                  const destination = event.relatedTarget;
                  if (destination?.matches('.rules-trigger, .quit-game')) return;
                  const restoreFocus = !destination || (
                    destination !== newRef.current && destination.matches('[data-tile], .actions button')
                  );
                  checkAnswer(pendingAnswer.current, restoreFocus);
                }
              }}
            >
              <option value="">Pick the answer</option>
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
          {complete && typeof newBest === 'number' && <PersonalBest time={clock(newBest)} />}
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
        {lateBest && <p role="status">{lateBest}</p>}
        {(storageWarning || settings.warning) && <p role="status">{storageWarning || settings.warning}</p>}
      </aside>
    </>
  );
}
