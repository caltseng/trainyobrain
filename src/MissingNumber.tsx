import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import { generateMissingNumber } from './missing-number.ts';
import { advanceDelay, preventRepeatActivation, timeSince } from './timing.ts';

export function MissingNumber({ arcade, practice = false }: { arcade?: ArcadePlay<undefined>; practice?: boolean }) {
  const [puzzle, setPuzzle] = useState(() => arcade || practice ? generateMissingNumber() : null);
  const [solved, setSolved] = useState(false);
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<number>(arcade?.onWrongAnswer);
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const started = useRef(0);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const pressedPuzzle = useRef<typeof puzzle>(null);
  const advancing = useRef(false);

  useLayoutEffect(() => {
    if (!puzzle) return;
    pressedPuzzle.current = null;
    started.current = gameNow();
    if (advancing.current) focusVisibleGameControl(choices.current);
    else focusGameControl(firstChoice.current);
    advancing.current = false;
  }, [puzzle, gameNow]);

  useLayoutEffect(() => {
    if (solved) choices.current?.focus({ preventScroll: true });
  }, [solved]);

  useEffect(() => {
    if (!puzzle || !solved || paused || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      cancel();
      setSolved(false);
      setPuzzle(generateMissingNumber(puzzle));
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [puzzle, solved, paused, arcade?.finished, cancel]);

  function pick(value: number) {
    if (!puzzle || solved || paused) return;
    arcade?.onAnswer(`Fill the blank: ${puzzle.start}, __, ${puzzle.start + 2}`, String(value), String(puzzle.answer));
    if (value !== puzzle.answer) {
      retry(value);
      play('retry');
      return;
    }
    clearRetry();
    setSolved(true);
    if (arcade) arcade.onComplete(timeSince(started.current, gameNow()));
    else practiceComplete?.();
    play('correct');
  }

  return (
    <section className="play-area missing-number" data-game="missing" aria-labelledby="missing-prompt" onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        <h2 id="missing-prompt">What number is missing?</h2>
        <GameSoundToggle />
      </div>
      {puzzle ? <>
        <div className="correct-host missing-sequence">
          <div id="missing-sequence" className="missing-tiles" role="img"
            aria-label={`${puzzle.start}, ${solved ? puzzle.answer : 'blank'}, ${puzzle.start + 2}`}>
            <span aria-hidden="true">{puzzle.start}</span>
            <span aria-hidden="true" data-blank={!solved}>{solved ? puzzle.answer : null}</span>
            <span aria-hidden="true">{puzzle.start + 2}</span>
          </div>
          {solved && <CorrectCelebration board="missing" />}
        </div>
        <div className="frame-choices missing-choices" role="group" aria-label="Number choices" ref={choices} tabIndex={-1}>
          {puzzle.choices.map((value, index) => (
            <button key={index} type="button" ref={index === 0 ? firstChoice : undefined}
              aria-describedby="missing-sequence" disabled={solved} data-correct={solved && value === puzzle.answer}
              data-retry={wrongAnswer?.value === value || undefined}
              onPointerDown={() => { pressedPuzzle.current = puzzle; }}
              onClick={(event) => {
                if (event.detail === 0 || pressedPuzzle.current === puzzle) pick(value);
              }}>{value}</button>
          ))}
        </div>
        <div className="frame-feedback missing-feedback" role="status">
          {solved ? <span>Nice! {puzzle.start}, {puzzle.answer}, {puzzle.start + 2}.</span>
            : wrongAnswer && <RetryFeedback key={wrongAnswer.revision} />}
        </div>
      </> : <button type="button" className="primary" onClick={() => setPuzzle(generateMissingNumber())}>Start</button>}
    </section>
  );
}
