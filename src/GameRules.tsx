import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { playSession } from './most-played.ts';
import { gameCatalog, type GameId } from './arcade-stats.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { collectGridProfileWrites } from './profile.ts';
import { cannotSave } from './storage-warnings.ts';

const rules: Record<GameId, readonly string[]> = {
  quicksum: [
    'Add all the numbers you see.',
    'Pick the answer that matches your total. If it is not right, try again!',
    'Example: 2 + 3 + 4 makes 9.',
  ],
  grid: [
    'Add every number on the board, even tiles you lock in.',
    'If it helps, tap tiles that add up to the group target or a multiple of it. On a 10 board, 6 + 4 locks in 10.',
    'Choose the grand total with Pick the answer. You can answer without locking in any tiles.',
  ],
  frame: [
    'In Count dots, count the dots and pick that number.',
    'In Missing, count the empty spaces with dashed outlines instead. The frame holds 5 or 10.',
    'Example: 7 dots in a Ten-frame leave 3 empty spaces. Pick 3 in Missing.',
  ],
  bonds: [
    'Find two numbers that add up to a third. Pick all three tiles in any order.',
    'In Rows the tiles line up. In Petals the tiles circle the flower; the center is not a tile.',
    'Example: Pick 2, 3, and 5 because 2 + 3 makes 5.',
  ],
  wordmix: [
    'Pick letter tiles in order to spell the word. Use Hint to reveal the clue.',
    'Use Undo to take back the last letter or Clear to start the word again.',
    'Example: For a pet that purrs, pick C, A, then T.',
  ],
  missing: [
    'Count up by one to find the number that goes in the blank.',
    'Example: In 3, ?, 5, pick 4.',
  ],
  firstletter: [
    'Look at the picture and say its name.',
    'Pick the letter or letter combo the word starts with. Use Show word if you need a hint.',
    'Example: Pick C for cat, Tr for trumpet, Sh for ship, or Th for thumb.',
  ],
  picturepick: [
    'Pick the word that matches the picture.',
    'If your choice is not right, try another word. You score a point for each picture you get right on the first try.',
    'Practice has 10 pictures and no timer. In Arcade you can choose how many pictures to play.',
  ],
  multiply: [
    'Count the rows and the dots in each row. Pick either count first, then the other.',
    'Pick the total number of dots to finish the equation.',
    'Example: For two rows with four dots each, pick 2, 4, and 8, or 4, 2, and 8.',
  ],
  fraction: [
    'Add or subtract the fractions, then pick the result. Try again if your first choice is not right.',
    'For unlike denominators, rewrite the fractions with a common denominator first.',
    'Example: 1/4 + 2/4 makes 3/4.',
  ],
};

const GameClock = createContext(() => performance.now());
const GamePaused = createContext(false);
const PracticeComplete = createContext<(() => void) | undefined>(undefined);

export function usePracticeComplete() {
  return useContext(PracticeComplete);
}

export function useGameClock() {
  return useContext(GameClock);
}

export function useGamePaused() {
  return useContext(GamePaused);
}

export function GameRules({ game, onOpen, onClose }: {
  game: GameId;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const title = useId();
  function dismiss() {
    dialog.current?.close();
    onClose?.();
    trigger.current?.focus();
  }
  return (
    <>
      <button type="button" className="rules-trigger" ref={trigger} aria-haspopup="dialog" onClick={() => {
        dialog.current?.showModal();
        onOpen?.();
        close.current?.focus();
      }}>
        How to play
      </button>
      <dialog ref={dialog} className="game-rules" aria-labelledby={title}
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}>
        <h2 id={title}>How to play {gameCatalog[game].name}</h2>
        <ol>{rules[game].map((step) => <li key={step}>{step}</li>)}</ol>
        <button type="button" className="rules-trigger" ref={close} onClick={dismiss}>
          Close
        </button>
      </dialog>
    </>
  );
}

function QuitGame({ arcade, disabled, onOpen, onClose, onQuit }: {
  arcade: boolean;
  disabled: boolean;
  onOpen: () => void;
  onClose: () => void;
  onQuit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  const detail = useId();
  return (
    <>
      <button type="button" className="quit-game" ref={trigger} disabled={disabled} aria-haspopup="dialog" onClick={() => {
        const confirm = dialog.current;
        if (!confirm || confirm.open) return;
        // Escape closes without a value, so clear the last choice first.
        confirm.returnValue = '';
        confirm.showModal();
        onOpen();
      }}>
        Quit
      </button>
      <dialog ref={dialog} className="quit-dialog" aria-labelledby={title} aria-describedby={detail}
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
        onClose={(event) => {
          onClose();
          if (event.currentTarget.returnValue === 'quit') onQuit();
          else trigger.current?.focus({ preventScroll: true });
        }}>
        <form method="dialog">
          <h2 id={title}>Quit this game?</h2>
          <p id={detail}>{arcade ? 'This arcade run won’t be saved. ' : ''}You’ll go back to the lobby.</p>
          <div className="quit-actions">
            {/* Keep playing comes first, so the modal opens on the safe choice. */}
            <button type="submit" className="primary" value="keep">Keep playing</button>
            <button type="submit" className="danger" value="quit">Quit game</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function GameWithRules({ game, children, onPauseChange, arcade = false, finished = false, onQuit }: {
  game: GameId;
  children: ReactNode;
  onPauseChange?: (paused: boolean) => void;
  arcade?: boolean;
  finished?: boolean;
  onQuit: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const [recordPractice] = useState(() => arcade ? undefined : playSession(game));
  const [historyWarning, setHistoryWarning] = useState('');
  const practiceSave = useRef<Promise<string> | undefined>(undefined);
  const [quitting, setQuitting] = useState(false);
  const pausedAt = useRef<number | null>(null);
  const pausedTime = useRef(0);
  const now = useRef(() => (pausedAt.current ?? performance.now()) - pausedTime.current);
  // How to play and Quit share one game clock, so any open dialog pauses play.
  function pause() {
    if (pausedAt.current !== null) return;
    pausedAt.current = performance.now();
    setPaused(true);
    onPauseChange?.(true);
  }
  function resume() {
    if (pausedAt.current === null) return;
    pausedTime.current += performance.now() - pausedAt.current;
    pausedAt.current = null;
    setPaused(false);
    onPauseChange?.(false);
  }
  function quit() {
    const { writes, stop } = collectGridProfileWrites();
    if (!practiceSave.current && !writes.size) {
      stop();
      onQuit();
      return;
    }
    setQuitting(true);
    async function finishQuit() {
      let history: Promise<string> | undefined;
      let failed = false;
      try {
        // Play can continue while Quit waits, so include writes started during the wait.
        while (writes.size || history !== practiceSave.current) {
          const batch = [...writes];
          writes.clear();
          history = practiceSave.current;
          const [, warnings] = await Promise.all([history, Promise.all(batch)]);
          if (warnings.some(Boolean)) failed = true;
        }
      } catch (error) {
        console.warn('Could not finish saving before returning to the lobby.', error);
        setHistoryWarning(cannotSave);
        failed = true;
      } finally {
        stop();
      }
      if (failed) setQuitting(false);
      else onQuit();
    }
    void finishQuit();
  }
  return (
    <GameClock.Provider value={now.current}>
      <div className="play-tools" data-game={game}>
        <PlayerTag className="play-player" />
        <GameRules game={game} onOpen={pause} onClose={resume} />
        {/* Stays in place once a run's last round is answered so the play area does not move. */}
        <QuitGame arcade={arcade} disabled={finished || quitting} onOpen={pause} onClose={resume} onQuit={quit} />
      </div>
      {historyWarning && <p className="lobby-save-warning" role="status">{historyWarning}</p>}
      <GamePaused.Provider value={paused}>
        <PracticeComplete.Provider value={recordPractice && (() => {
          if (!practiceSave.current) {
            practiceSave.current = recordPractice();
            void practiceSave.current.then(setHistoryWarning);
          }
        })}>{children}</PracticeComplete.Provider>
      </GamePaused.Provider>
    </GameClock.Provider>
  );
}
