import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { generateArrayMultiply, type ArraySettings } from './array-multiply.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { ArrayMultiplySettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { mergeEditedSettings, playerSettings } from './player-settings.ts';
import { advanceDelay, preventRepeatActivation, timeSince } from './timing.ts';

type ChoicePress = { puzzle: ReturnType<typeof generateArrayMultiply>; step: number; value: number };

export function ArrayMultiply({ arcade, initialSettings }: { arcade?: ArcadePlay<ArraySettings>; initialSettings?: ArraySettings }) {
  const [store] = useState(playerSettings);
  const [profile] = useState(() => {
    if (initialSettings !== undefined) return { value: initialSettings, warning: '' };
    const saved = store.read();
    const game = saved.game('multiply');
    return { value: game.value, warning: saved.warning || game.warning };
  });
  const [settings, setSettings] = useState(arcade?.settings ?? profile.value);
  const [warning, setWarning] = useState(profile.warning);
  const [puzzle, setPuzzle] = useState(() => arcade || initialSettings !== undefined ? generateArrayMultiply(settings) : null);
  const [first, setFirst] = useState<number>();
  const [second, setSecond] = useState<number>();
  const [solved, setSolved] = useState(false);
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<number>(arcade?.onWrongAnswer);
  const step = first === undefined ? 0 : second === undefined ? 1 : 2;
  const { prepare, play, cancel } = useGameSound();
  const now = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const started = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const presses = useRef(new Map<number, ChoicePress>());
  const released = useRef<(ChoicePress & { pointerId: number }) | undefined>(undefined);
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
      presses.current.clear();
      released.current = undefined;
      setFirst(undefined);
      setSecond(undefined);
      setSolved(false);
      setPuzzle(generateArrayMultiply(settings, puzzle));
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [puzzle, solved, paused, arcade?.finished, cancel, settings]);

  function pick(value: number) {
    if (!puzzle || paused || solved) return;
    const other = first === puzzle.rows ? puzzle.columns : puzzle.rows;
    const correct = step === 0 ? value === puzzle.rows || value === puzzle.columns
      : step === 1 ? value === other : value === puzzle.total;
    if (arcade) {
      const expected = step === 0 && puzzle.rows !== puzzle.columns ? `${puzzle.rows} or ${puzzle.columns}`
        : String(step === 0 ? puzzle.rows : step === 1 ? other : puzzle.total);
      arcade.onAnswer(`${puzzle.rows} rows of ${puzzle.columns} dots: ${['first factor', 'second factor', 'total'][step]}`,
        String(value), expected, step);
    }
    if (!correct) {
      retry(value);
      play('retry');
      return;
    }
    clearRetry();
    if (step < 2) {
      if (step === 0) setFirst(value);
      else setSecond(value);
      play('tile', { tile: step + 1 });
      return;
    }
    setSolved(true);
    if (arcade) arcade.onComplete(timeSince(started.current, now()));
    else practiceComplete?.();
    play('correct');
  }

  return (
    <section className="play-area array-multiply" data-game="multiply" aria-labelledby="array-multiply-prompt"
      onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        <h2 id="array-multiply-prompt">What multiplication matches?</h2>
        <GameSoundToggle />
      </div>
      {warning && <p role="status">{warning}</p>}
      {puzzle ? <>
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
        <div className="frame-choices array-choices" data-count={puzzle.choices.length} role="group" ref={choices} tabIndex={-1}
          aria-label={solved ? 'Round complete' : ['First factor', 'Second factor', 'Total'][step]}>
          {puzzle.choices.map((value, index) => (
            <button key={index} type="button" disabled={solved} data-correct={solved && value === puzzle.total}
              data-retry={wrongAnswer?.value === value || undefined}
              onPointerDown={({ pointerId }) => {
                released.current = undefined;
                presses.current.set(pointerId, { puzzle, step, value });
              }}
              onPointerCancel={({ pointerId }) => { presses.current.delete(pointerId); }}
              onPointerUp={({ pointerId }) => {
                const press = presses.current.get(pointerId);
                presses.current.delete(pointerId);
                released.current = press?.value === value ? { ...press, pointerId } : undefined;
              }}
              onClick={(event) => {
                const release = released.current;
                released.current = undefined;
                // Older browsers dispatch click as a MouseEvent without a pointer ID.
                const native = event.nativeEvent;
                const samePointer = !('pointerId' in native) || native.pointerId === release?.pointerId;
                if (event.detail === 0 || (samePointer && release?.puzzle === puzzle && release.step === step && release.value === value)) {
                  pick(value);
                }
              }}>{value}</button>
          ))}
        </div>
        <div className="frame-feedback array-feedback" role="status">
          {solved ? <strong>Nice! {first} &times; {second} = {puzzle.total}</strong>
            : wrongAnswer ? <RetryFeedback key={wrongAnswer.revision} />
            : step > 0 && <span className="visually-hidden">{step === 1
              ? `${first} accepted. Choose the second factor.`
              : `${second} accepted. Choose the total.`}</span>}
        </div>
      </> : <>
        <div className="settings"><ArrayMultiplySettings value={settings} onChange={(changes) => {
          setSettings((previous) => ({ ...previous, ...changes }));
        }} /></div>
        <button type="button" className="primary" onClick={() => {
          const edited = settings.maximum !== profile.value.maximum || settings.choiceCount !== profile.value.choiceCount;
          const saveWarning = edited ? store.saveGame('multiply', (latest) => mergeEditedSettings(latest, profile.value, settings)) : '';
          const saved = store.read();
          const latest = saved.game('multiply');
          const applied = saveWarning ? settings : latest.value;
          setWarning([saved.warning || latest.warning, saveWarning].filter(Boolean).join(' '));
          setSettings(applied);
          prepare();
          setPuzzle(generateArrayMultiply(applied));
        }}>Start</button>
      </>}
    </section>
  );
}
