import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { QuicksumSettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import type { ArcadePlay } from './arcade.ts';
import { defaultQuicksumSettings, generateQuicksum, validQuicksumMaximum } from './quicksum.ts';
import { advanceDelay, preventRepeatActivation, secondsLabel, timeSince } from './timing.ts';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { useGameSettings } from './use-game-settings.ts';
import { mergeEditedSettings } from './player-settings.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';

type QuicksumSettingsValue = typeof defaultQuicksumSettings;

export function Quicksum({ arcade, initialSettings }: { arcade?: ArcadePlay<QuicksumSettingsValue>; initialSettings?: QuicksumSettingsValue }) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const preferences = useGameSettings('quicksum');
  const [settings, setSettings] = useState(arcade?.settings ?? initialSettings ?? preferences.value);
  const [draft, setDraft] = useState(settings);
  const savedDraftBase = useRef(settings);
  const [problem, setProblem] = useState(() => generateQuicksum(settings));
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<number>(arcade?.onWrongAnswer);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const started = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const focusNext = useRef<'start' | 'advance' | null>(arcade || initialSettings ? 'start' : null);
  const pressedProblem = useRef<typeof problem | null>(null);
  const solved = elapsed !== null;
  const validMaximum = validQuicksumMaximum(draft.maximum);

  useLayoutEffect(() => {
    pressedProblem.current = null;
    started.current = gameNow();
    if (focusNext.current === 'advance') focusVisibleGameControl(choices.current, feedback.current);
    else if (focusNext.current === 'start') focusGameControl(firstChoice.current);
    focusNext.current = null;
  }, [problem, gameNow]);

  useLayoutEffect(() => {
    if (solved) feedback.current?.focus({ preventScroll: true });
  }, [solved]);

  function start(nextSettings: typeof settings, focus: 'start' | 'advance' = 'start') {
    cancel();
    focusNext.current = focus;
    setProblem(generateQuicksum(nextSettings));
    clearRetry();
    setElapsed(null);
  }

  useEffect(() => {
    if (paused || !solved || arcade?.finished) return;
    const timer = window.setTimeout(() => start(settings, 'advance'), advanceDelay);
    return () => window.clearTimeout(timer);
  }, [paused, solved, settings, arcade?.finished]);

  return (
    <>
      <section
        className="play-area quicksum" data-game="quicksum"
        aria-labelledby="quicksum-prompt"
        onKeyDown={preventRepeatActivation}
      >
        <div className="game-prompt">
          <h2 id="quicksum-prompt">Add the numbers</h2>
          <GameSoundToggle />
        </div>
        <div className="equation quicksum-problem correct-host" id="quicksum-numbers"
          data-size={settings.addends <= 4 && settings.maximum <= 9 ? 'default' : settings.maximum <= 9 ? 'medium' : 'long'}>
          <strong>{problem.numbers.join(' + ')}</strong>
          {solved && <CorrectCelebration board="quicksum" />}
        </div>
        <div className="frame-choices quicksum-choices" role="group" aria-label="Answer choices" ref={choices}>
          {problem.choices.map((choice, index) => (
            <button
              key={index}
              type="button"
              ref={index === 0 ? firstChoice : undefined}
              aria-describedby={index === 0 ? 'quicksum-numbers' : undefined}
              disabled={solved}
              data-correct={solved && choice === problem.total}
              data-retry={wrongAnswer?.value === choice || undefined}
              onPointerDown={() => {
                pressedProblem.current = problem;
              }}
              onClick={(event) => {
                if (solved || (event.detail !== 0 && pressedProblem.current !== problem)) return;
                arcade?.onAnswer(problem.numbers.join(' + '), String(choice), String(problem.total));
                if (choice === problem.total) {
                  clearRetry();
                  const duration = timeSince(started.current, gameNow());
                  setElapsed(duration);
                  practiceComplete?.();
                  arcade?.onComplete(duration);
                  play('correct');
                } else {
                  retry(choice);
                  play('retry');
                }
              }}
            >
              {choice}
            </button>
          ))}
        </div>
        <div className="frame-feedback" role="status" tabIndex={-1} ref={feedback}>
          {solved ? (
            <>
              <strong>Correct!</strong>
              <span>{secondsLabel(elapsed)}</span>
            </>
          ) : wrongAnswer && <RetryFeedback key={wrongAnswer.revision} />}
        </div>
      </section>
      {!arcade && <aside className="side">
        <details className="card">
          <summary>Game settings</summary>
          <form
            className="settings"
            onSubmit={(event) => {
              event.preventDefault();
              if (!validMaximum) return;
              let applied = draft;
              const warning = preferences.save((latest) => {
                applied = mergeEditedSettings(latest, savedDraftBase.current, draft);
                return applied;
              });
              if (warning) applied = draft;
              else savedDraftBase.current = applied;
              setDraft(applied);
              start(applied);
              setSettings(applied);
            }}
          >
            <QuicksumSettings value={draft} onChange={setDraft} />
            <button type="submit" disabled={!validMaximum}>Apply settings</button>
          </form>
        </details>
      </aside>}
      {preferences.warning && <p role="status">{preferences.warning}</p>}
    </>
  );
}
