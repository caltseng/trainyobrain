import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback } from './RetryFeedback.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { WordMixSettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { advanceDelay, preventRepeatActivation, secondsLabel, timeSince } from './timing.ts';
import { useGameSettings } from './use-game-settings.ts';
import { drawWordMixArcade, generateWordMix } from './wordmix.ts';
import { focusVisibleGameControl } from './focus.ts';

export function WordMix({ arcade, initialSettings }: { arcade?: ArcadePlay<number>; initialSettings?: number }) {
  const { play, cancel } = useGameSound();
  const now = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const preferences = useGameSettings('wordmix');
  const [maximum, setMaximum] = useState(arcade?.settings ?? initialSettings ?? preferences.value);
  const [draft, setDraft] = useState(maximum);
  const [{ puzzle, used }, setRound] = useState(() => arcade
    ? drawWordMixArcade(maximum)
    : { puzzle: generateWordMix(maximum), used: undefined });
  const [hintVisible, setHintVisible] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const started = useRef(0);
  const focusTile = useRef<number | 'advance' | null>(arcade || initialSettings ? 0 : null);
  const pointerPuzzle = useRef<typeof puzzle | null>(null);
  const tiles = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const solved = elapsed !== null;
  const incorrect = picked.length === puzzle.letters.length && !solved;

  useLayoutEffect(() => {
    started.current = now();
  }, [puzzle, now]);

  useLayoutEffect(() => {
    if (solved) feedback.current?.focus({ preventScroll: true });
    else if (focusTile.current === 'advance') focusVisibleGameControl(tiles.current, feedback.current);
    else if (focusTile.current !== null) tiles.current?.querySelectorAll('button')[focusTile.current]?.focus();
    focusTile.current = null;
  }, [puzzle, picked, solved]);

  function start(cap: number, focus: 0 | 'advance' = 0) {
    cancel();
    focusTile.current = focus;
    setRound(used
      ? drawWordMixArcade(cap, used)
      : { puzzle: generateWordMix(cap, puzzle.word), used: undefined });
    setHintVisible(false);
    setPicked([]);
    setElapsed(null);
  }

  useEffect(() => {
    if (paused || !solved || arcade?.finished) return;
    const timer = window.setTimeout(() => start(maximum, 'advance'), advanceDelay);
    return () => window.clearTimeout(timer);
  }, [paused, solved, maximum, arcade?.finished, puzzle]);

  function choose(index: number, moveFocus: boolean) {
    if (solved || picked.includes(index)) return;
    const next = [...picked, index];
    setPicked(next);
    const tile = next.length;
    if (next.length === puzzle.letters.length) {
      const submitted = next.map((tile) => puzzle.letters[tile]).join('');
      arcade?.onAnswer(`Make a word from ${puzzle.letters.join(', ')}. Clue: ${puzzle.clue}`, submitted, puzzle.word);
      if (submitted === puzzle.word) {
        const duration = timeSince(started.current, now());
        setElapsed(duration);
        practiceComplete?.();
        arcade?.onComplete(duration);
        play('correct', { tile });
      } else {
        arcade?.onWrongAnswer();
        play('retry', { tile });
      }
      return;
    }
    play('tile', { tile });
    if (moveFocus) {
      for (let step = 1; step < puzzle.letters.length; step++) {
        const candidate = (index + step) % puzzle.letters.length;
        if (!next.includes(candidate)) {
          focusTile.current = candidate;
          break;
        }
      }
    }
  }

  return (
    <>
      <section className="play-area wordmix" data-game="wordmix" aria-labelledby="wordmix-prompt"
        onKeyDown={preventRepeatActivation}>
        <div className="game-prompt">
          <h2 id="wordmix-prompt">Make the word</h2>
          <div className="wordmix-tools">
            <button type="button" className="wordmix-hint" aria-expanded={hintVisible} aria-controls="wordmix-clue"
              onClick={() => setHintVisible(!hintVisible)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              Hint
            </button>
            <GameSoundToggle />
          </div>
        </div>
        <div className="wordmix-answer" data-solved={solved}>
          <p id="wordmix-clue" aria-live="polite" aria-atomic="true">
            {hintVisible && <><strong>Clue:</strong> {puzzle.clue}</>}
          </p>
          <div className="wordmix-slots correct-host" role="list" aria-label="Word slots" data-retry={incorrect || undefined}
            style={{ '--wordmix-slot-count': puzzle.letters.length } as CSSProperties}>
            {puzzle.letters.map((_, slot) => {
              const letter = puzzle.letters[picked[slot]];
              return <span key={slot} role="listitem" aria-label={`Slot ${slot + 1}: ${letter ?? 'empty'}`}>
                {letter}
              </span>;
            })}
            {solved && <CorrectCelebration board="wordmix" />}
          </div>
        </div>
        <div className="wordmix-tiles" role="group" aria-label="Letter tiles"
          aria-describedby={hintVisible ? 'wordmix-clue' : undefined} ref={tiles}>
          {puzzle.letters.map((letter, index) => (
            <button key={index} className="tile" type="button" data-picked={picked.includes(index)} aria-disabled={solved || picked.includes(index)}
              tabIndex={solved || picked.includes(index) ? -1 : undefined}
              onPointerDown={() => { pointerPuzzle.current = puzzle; }}
              onClick={(event) => {
                if (event.detail !== 0 && pointerPuzzle.current !== puzzle) return;
                choose(index, event.currentTarget === document.activeElement);
              }}>
              {letter}
            </button>
          ))}
        </div>
        <div className="wordmix-actions">
          <button type="button" aria-disabled={solved || !picked.length} onClick={() => {
            if (!solved && picked.length) {
              play('tile', { tile: 'deselect' });
              if (incorrect) focusTile.current = picked[picked.length - 1];
              setPicked(picked.slice(0, -1));
            }
          }}>Undo</button>
          <button type="button" aria-disabled={solved || !picked.length} onClick={() => {
            if (!solved && picked.length) {
              play('tile', { tile: 'deselect' });
              focusTile.current = 0;
              setPicked([]);
            }
          }}>Clear</button>
        </div>
        <div className="frame-feedback" role="status" tabIndex={-1} ref={feedback}>
          {solved ? <><strong>Correct!</strong><span>{secondsLabel(elapsed)}</span></>
            : incorrect && <RetryFeedback />}
        </div>
      </section>
      {!arcade && <aside className="side">
        <details className="card">
          <summary>Game settings</summary>
          <form className="settings" onSubmit={(event) => {
            event.preventDefault();
            preferences.save(() => draft);
            setMaximum(draft);
            start(draft);
          }}>
            <WordMixSettings value={draft} onChange={setDraft} />
            <button type="submit">Apply settings</button>
          </form>
        </details>
      </aside>}
      {preferences.warning && <p role="status">{preferences.warning}</p>}
    </>
  );
}
