import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { gameNames, type GameId } from './arcade-stats.ts';
import { PlayerTag } from './PlayerProfiles.tsx';

const rules: Record<GameId, readonly string[]> = {
  quicksum: [
    'Add all the numbers you see.',
    'Pick the answer that matches your total. If it is not right, try again!',
    'Example: 2 + 3 + 4 makes 9.',
  ],
  grid: [
    'Add every number on the board, even tiles you lock in.',
    'If it helps, tap tiles that add up to the group target or a multiple of it. On a 10 board, 6 + 4 locks in 10.',
    'Pick the grand total in the Total menu. You can answer without locking in any tiles.',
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
    'Read the clue, then pick letter tiles in order to spell the word.',
    'Use Undo to take back the last letter or Clear to start the word again.',
    'Example: For a pet that purrs, pick C, A, then T.',
  ],
};

const GameClock = createContext(() => performance.now());
const GamePaused = createContext(false);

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
        <h2 id={title}>How to play {gameNames[game]}</h2>
        <ol>{rules[game].map((step) => <li key={step}>{step}</li>)}</ol>
        <button type="button" className="rules-trigger" ref={close} onClick={dismiss}>
          Close
        </button>
      </dialog>
    </>
  );
}

export function GameWithRules({ game, children, onPauseChange }: {
  game: GameId;
  children: ReactNode;
  onPauseChange?: (paused: boolean) => void;
}) {
  const [paused, setPaused] = useState(false);
  const pausedAt = useRef<number | null>(null);
  const pausedTime = useRef(0);
  const now = useRef(() => (pausedAt.current ?? performance.now()) - pausedTime.current);
  return (
    <GameClock.Provider value={now.current}>
      <div className="play-tools" data-game={game}>
        <PlayerTag className="play-player" />
        <GameRules game={game} onOpen={() => {
          pausedAt.current = performance.now();
          setPaused(true);
          onPauseChange?.(true);
        }} onClose={() => {
          if (pausedAt.current !== null) pausedTime.current += performance.now() - pausedAt.current;
          pausedAt.current = null;
          setPaused(false);
          onPauseChange?.(false);
        }} />
      </div>
      <GamePaused.Provider value={paused}>{children}</GamePaused.Provider>
    </GameClock.Provider>
  );
}
