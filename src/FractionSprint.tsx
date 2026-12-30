import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import { FractionNotation } from './FractionNotation.tsx';
import { expressionLabel, fractionLabel, generateFractionSprint, type Fraction, type FractionLevel } from './fraction-sprint.ts';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { FractionLevelSettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { playerSettings } from './player-settings.ts';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { advanceDelay, preventRepeatActivation, timeSince } from './timing.ts';

export function FractionSprint({ arcade, initialLevel }: { arcade?: ArcadePlay<FractionLevel>; initialLevel?: FractionLevel }) {
  const [store] = useState(playerSettings);
  const [profile] = useState(() => {
    if (initialLevel !== undefined) return { value: initialLevel, warning: '' };
    const saved = store.read();
    const game = saved.game('fraction');
    return { value: game.value, warning: saved.warning || game.warning };
  });
  const [level, setLevel] = useState(arcade?.settings ?? profile.value);
  const [saveWarning, setSaveWarning] = useState('');
  const warning = [profile.warning, saveWarning].filter(Boolean).join(' ');
  const [puzzle, setPuzzle] = useState(() => arcade || initialLevel !== undefined ? generateFractionSprint(level) : null);
  const [solved, setSolved] = useState(false);
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<Fraction>(arcade?.onWrongAnswer);
  const { prepare, play, cancel } = useGameSound();
  const now = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const started = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const pressedPuzzle = useRef<typeof puzzle>(null);
  const advancing = useRef(false);

  useLayoutEffect(() => {
    if (!puzzle) return;
    pressedPuzzle.current = null;
    started.current = now();
    if (advancing.current) focusVisibleGameControl(choices.current);
    else focusGameControl(choices.current?.querySelector('button'));
    advancing.current = false;
  }, [puzzle, now]);

  useLayoutEffect(() => {
    if (solved) choices.current?.focus({ preventScroll: true });
  }, [solved]);

  useEffect(() => {
    if (!puzzle || !solved || paused || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      cancel();
      setSolved(false);
      setPuzzle(generateFractionSprint(level, puzzle));
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [puzzle, solved, paused, arcade?.finished, cancel, level]);

  function pick(value: Fraction) {
    if (!puzzle || solved || paused) return;
    arcade?.onAnswer(expressionLabel(puzzle), fractionLabel(value), fractionLabel(puzzle.answer));
    if (value !== puzzle.answer) {
      retry(value);
      play('retry');
      return;
    }
    clearRetry();
    setSolved(true);
    if (arcade) arcade.onComplete(timeSince(started.current, now()));
    else practiceComplete?.();
    play('correct');
  }

  return (
    <section className="play-area fraction-sprint" data-game="fraction" aria-labelledby="fraction-prompt"
      onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        <h2 id="fraction-prompt">What is the result?</h2>
        <GameSoundToggle />
      </div>
      {warning && <p role="status">{warning}</p>}
      {puzzle ? <>
        <div className="correct-host fraction-board">
          <div id="fraction-expression" className="fraction-expression" role="img" aria-label={expressionLabel(puzzle)}>
            <FractionNotation value={puzzle.left} />
            <span aria-hidden="true">{puzzle.operator === '+' ? '+' : '\u2212'}</span>
            <FractionNotation value={puzzle.right} />
          </div>
          {solved && <CorrectCelebration board="fraction" />}
        </div>
        <div className="frame-choices fraction-choices" role="group" aria-label="Fraction choices" ref={choices} tabIndex={-1}>
          {puzzle.choices.map((value, index) => <button key={index} type="button" aria-label={fractionLabel(value)}
            aria-describedby="fraction-expression" disabled={solved} data-correct={solved && value === puzzle.answer}
            data-retry={wrongAnswer?.value === value || undefined}
            onPointerDown={() => { pressedPuzzle.current = puzzle; }}
            onClick={(event) => {
              if (event.detail === 0 || pressedPuzzle.current === puzzle) pick(value);
            }}><FractionNotation value={value} /></button>)}
        </div>
        <div className="frame-feedback" role="status">
          {solved ? <strong>Correct!</strong> : wrongAnswer && <RetryFeedback key={wrongAnswer.revision} />}
        </div>
      </> : <div className="settings">
        <FractionLevelSettings value={level} onChange={(next) => {
          setLevel(next);
          setSaveWarning(store.saveGame('fraction', () => next));
        }} />
        <button type="button" className="primary" onClick={() => {
          prepare();
          setPuzzle(generateFractionSprint(level));
        }}>Start</button>
      </div>}
    </section>
  );
}
