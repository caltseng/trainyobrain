import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { generateArrayMultiply, type ArrayMaximum } from './array-multiply.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { ArrayMultiplySettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { playerSettings } from './player-settings.ts';
import { advanceDelay, preventRepeatActivation, timeSince } from './timing.ts';

export function ArrayMultiply({ arcade, initialSettings }: { arcade?: ArcadePlay<ArrayMaximum>; initialSettings?: ArrayMaximum }) {
  const [store] = useState(playerSettings);
  const [profile] = useState(() => initialSettings === undefined ? store.read().game('multiply') : { value: initialSettings, warning: '' });
  const [maximum, setMaximum] = useState(arcade?.settings ?? profile.value);
  const [warning, setWarning] = useState(profile.warning);
  const [puzzle, setPuzzle] = useState(() => arcade || initialSettings !== undefined ? generateArrayMultiply(maximum) : null);
  const [first, setFirst] = useState<number>();
  const [second, setSecond] = useState<number>();
  const [feedback, setFeedback] = useState<'retry' | 'correct' | null>(null);
  const solved = feedback === 'correct';
  const step = first === undefined ? 0 : second === undefined ? 1 : 2;
  const { prepare, play, cancel } = useGameSound();
  const now = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const started = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const pressedChoices = useRef<number[] | undefined>(undefined);
  const advancing = useRef(false);

  useLayoutEffect(() => {
    if (puzzle) started.current = now();
  }, [puzzle, now]);

  useLayoutEffect(() => {
    if (!puzzle) return;
    if (solved) choices.current?.focus({ preventScroll: true });
    else if (advancing.current) focusVisibleGameControl(choices.current);
    else focusGameControl(choices.current?.querySelector('button'));
    advancing.current = false;
  }, [puzzle, solved, step]);

  useEffect(() => {
    if (!puzzle || !solved || paused || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      cancel();
      advancing.current = true;
      setFirst(undefined);
      setSecond(undefined);
      setFeedback(null);
      setPuzzle(generateArrayMultiply(maximum, puzzle));
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [puzzle, solved, paused, arcade?.finished, cancel, maximum]);

  function pick(value: number) {
    if (!puzzle || paused || solved) return;
    const other = first === puzzle.rows ? puzzle.columns : puzzle.rows;
    const correct = step === 0 ? value === puzzle.rows || value === puzzle.columns
      : step === 1 ? value === other : value === puzzle.total;
    if (!correct) {
      setFeedback('retry');
      play('retry');
      return;
    }
    if (step < 2) {
      if (step === 0) setFirst(value);
      else setSecond(value);
      setFeedback(null);
      play('tile');
      return;
    }
    setFeedback('correct');
    if (arcade) arcade.onComplete(timeSince(started.current, now()));
    else practiceComplete?.();
    play('correct');
  }

  const values = !puzzle ? undefined : step === 0 ? puzzle.firstChoices : step === 2 ? puzzle.totalChoices
    : first === puzzle.rows ? puzzle.forColumns ?? puzzle.forRows : puzzle.forRows;

  return (
    <section className="play-area array-multiply" data-game="multiply" aria-labelledby="array-multiply-prompt"
      onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        <h2 id="array-multiply-prompt">What multiplication matches?</h2>
        <GameSoundToggle />
      </div>
      {warning && <p role="status">{warning}</p>}
      {puzzle && values ? <>
        <div className="correct-host array-board">
          <ul className="array-rows" role="list" aria-label="Rows">
            {Array.from({ length: puzzle.rows }, (_, row) => (
              <li key={row}>
                <ul className="array-row" role="list" aria-label="Dots">
                  {Array.from({ length: puzzle.columns }, (_, column) => (
                    <li key={column} className="array-dot"><span className="visually-hidden">Dot</span></li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {solved && <CorrectCelebration board="multiply" />}
        </div>
        <div className="array-equation" role="group" aria-label="Equation">
          <span data-active={step === 0}>{first ?? '?'}</span> &times;{' '}
          <span data-active={step === 1}>{second ?? '?'}</span> ={' '}
          <span data-active={!solved && step === 2}>{solved ? puzzle.total : '?'}</span>
        </div>
        <div className="frame-choices array-choices" role="group" ref={choices} tabIndex={-1}
          aria-label={solved ? 'Round complete' : ['First factor', 'Second factor', 'Total'][step]}>
          {values.map((value, index) => (
            <button key={index} type="button" disabled={solved} data-correct={solved && value === puzzle.total}
              onPointerDown={() => { pressedChoices.current = values; }}
              onClick={(event) => {
                if (event.detail === 0 || pressedChoices.current === values) pick(value);
              }}>{value}</button>
          ))}
        </div>
        <div className="frame-feedback array-feedback" role="status">
          {solved ? <strong>Nice! {first} &times; {second} = {puzzle.total}</strong>
            : feedback === 'retry' && <span className="try-again">Try again!</span>}
        </div>
      </> : <>
        <div className="settings"><ArrayMultiplySettings value={maximum} onChange={setMaximum} /></div>
        <button type="button" className="primary" onClick={() => {
          setWarning(store.saveGame('multiply', () => maximum));
          prepare();
          setPuzzle(generateArrayMultiply(maximum));
        }}>Start</button>
      </>}
    </section>
  );
}
