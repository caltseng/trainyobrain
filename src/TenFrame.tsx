import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { PersonalBest } from './ArcadeCelebration.tsx';
import { FrameSettings } from './GameSettings.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import type { ArcadePlay } from './arcade.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import {
  checkFrameAnswer,
  choices,
  generateFrame,
  frameAnswer,
  readFrameProfile,
  recordFrameAnswer,
  updateFrameProfile,
  type CorrectAnswer,
  type Frame,
  type FrameMode,
  type FrameSize,
} from './ten-frame.ts';
import { cannotSave } from './storage-warnings.ts';
import { advanceDelay, beatsBest, preventRepeatActivation, secondsLabel, type BestTimes } from './timing.ts';
import { bestLabel } from './players.ts';
import { useGameSettings } from './use-game-settings.ts';

type FrameSettingsValue = { mode: FrameMode; size: FrameSize };

export function TenFrame({ arcade, initialSettings }: { arcade?: ArcadePlay<FrameSettingsValue>; initialSettings?: FrameSettingsValue }) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const settings = arcade?.settings ?? initialSettings;
  const preferences = useGameSettings('frame');
  const pendingSettings = useRef<Partial<FrameSettingsValue>>({});
  const [profile, setProfile] = useState(() => ({ ...readFrameProfile(), ...preferences.value, ...settings }));
  const [frame, setFrame] = useState<Frame | null>(() => settings ? generateFrame(profile.mode, profile.size) : null);
  const [answer, setAnswer] = useState<CorrectAnswer | null>(null);
  const [feedback, setFeedback] = useState('');
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<number>(arcade?.onWrongAnswer);
  const [newBest, setNewBest] = useState<number | null>(null);
  const started = useRef(0);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  const pressedFrame = useRef<Frame | null>(null);
  const advancing = useRef(false);

  useLayoutEffect(() => {
    if (frame) {
      pressedFrame.current = null;
      if (advancing.current) focusVisibleGameControl(choicesRef.current);
      else focusGameControl(firstChoice.current);
      advancing.current = false;
      started.current = gameNow();
    }
  }, [frame, gameNow]);

  useLayoutEffect(() => {
    if (answer) choicesRef.current?.focus({ preventScroll: true });
  }, [answer]);

  useEffect(() => {
    if (paused || !answer || !frame || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      setFrame(generateFrame(profile.mode, profile.size, frame.count));
      resetAnswer();
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [paused, answer, frame, profile.mode, profile.size, arcade?.finished]);

  function persist(updateBest: (best: BestTimes) => BestTimes) {
    // After a failed write, this tab's best times hold progress the save is missing.
    const unsaved = profile.warning === cannotSave;
    const result = updateFrameProfile({}, (latest) => updateBest(unsaved ? profile.best : latest));
    if (result.status === 'unreadable') {
      // Keep playing from memory; never replace an unreadable save with these records.
      setProfile({ ...profile, best: updateBest(profile.best), warning: result.warning });
      return profile.best;
    }
    setProfile({ ...profile, best: result.profile.best, warning: result.status === 'saved' ? '' : cannotSave });
    return unsaved ? profile.best : result.previous;
  }

  function resetAnswer() {
    cancel();
    setAnswer(null);
    setFeedback('');
    clearRetry();
    setNewBest(null);
  }

  function pick(count: number) {
    if (!frame || answer) return;
    const result = checkFrameAnswer(frame, count, started.current, !wrongAnswer, gameNow());
    arcade?.onAnswer(`Count the ${frame.mode === 'missing' ? 'empty' : 'filled'} spaces: ${frame.count} dots in a ${frame.size}-frame`,
      String(count), String(frameAnswer(frame)));
    if (!result.correct) {
      retry(count);
      play('retry');
      return;
    }
    clearRetry();
    setAnswer(result);
    practiceComplete?.();
    let best = false;
    if (arcade) arcade.onComplete(result.elapsed);
    else if (result.firstTry) {
      const previous = persist((times) => recordFrameAnswer(times, frame, result));
      best = beatsBest(previous, `${frame.size}:${frame.mode}`, result.elapsed);
    }
    if (best) setNewBest(result.elapsed);
    play(best ? 'best' : 'correct');
    setFeedback(
      `Nice! ${secondsLabel(result.elapsed)}${result.quick ? ' \u2605 Quick answer!' : ''}${best ? ` \u2605 ${bestLabel()}` : ''}`,
    );
  }

  function quickPick(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const number = event.key.toLowerCase() === 't' ? 10 : /^[1-9]$/.test(event.key) ? Number(event.key) : null;
    if (number === null || number > profile.size) return;
    event.preventDefault();
    if (!event.repeat) pick(number);
  }

  function rowLabel(offset: number) {
    return frame?.cells
      .slice(offset, offset + 5)
      .map((filled) => (filled ? 'dot' : 'empty'))
      .join(', ');
  }

  return (
    <>
      <section
        className="play-area ten-frame" data-game="frame"
        aria-labelledby="frame-prompt"
        onKeyDown={preventRepeatActivation}
      >
        <div className="game-prompt">
          <h2 id="frame-prompt">
            {profile.mode === 'missing' ? `How many more make ${profile.size}?` : 'How many dots?'}
          </h2>
          <GameSoundToggle />
        </div>
        {answer && newBest !== null && <PersonalBest time={secondsLabel(newBest)} />}
        <div className="correct-host correct-frame-host">
          <div
            id="dot-frame"
            className="dot-frame"
            role="img"
            aria-label={
              frame
                ? profile.size === 5
                  ? `Five frame: ${rowLabel(0)}.`
                  : `Ten frame. Top: ${rowLabel(0)}. Bottom: ${rowLabel(5)}.`
                : `${profile.size === 5 ? 'Five' : 'Ten'} frame not started`
            }
          >
            {(frame?.cells ?? Array<boolean>(profile.size).fill(false)).map((filled, index) => (
              <div className="frame-cell" key={index} aria-hidden="true">
                {filled ? <span className="frame-dot" /> : answer || (frame && profile.mode === 'missing') ? <span className="frame-dot missing" /> : null}
              </div>
            ))}
          </div>
          {answer && newBest === null && <CorrectCelebration board="frame" />}
        </div>
        <div
          className="frame-choices"
          role="group"
          aria-label="Number choices"
          ref={choicesRef}
          tabIndex={-1}
          onKeyDown={quickPick}
        >
          {choices.slice(0, profile.size).map((count) => (
            <button
              key={count}
              type="button"
              ref={count === 1 ? firstChoice : undefined}
              aria-describedby={count === 1 ? 'dot-frame' : undefined}
              disabled={!frame || answer !== null}
              data-correct={answer !== null && frame !== null && count === frameAnswer(frame)}
              data-retry={wrongAnswer?.value === count || undefined}
              onPointerDown={() => {
                pressedFrame.current = frame;
              }}
              onClick={(event) => {
                if (event.detail === 0 || pressedFrame.current === frame) pick(count);
              }}
            >
              {count}
            </button>
          ))}
        </div>
        <div className="frame-feedback" role="status">
          {answer && (
            <strong>
              {frame?.count} + {answer.missing} = {profile.size}
            </strong>
          )}
          {wrongAnswer ? <RetryFeedback key={wrongAnswer.revision} /> : feedback && <span>{feedback}</span>}
        </div>
        {!frame && (
          <button
            type="button"
            className="primary frame-next"
            onClick={() => {
              setFrame(generateFrame(profile.mode, profile.size));
              resetAnswer();
            }}
          >
            Start
          </button>
        )}
      </section>
      <aside className="side">
        <section className="score card" aria-label="My best times">
          <h2>My best times</h2>
          <dl className="records">
            {([5, 10] as const).flatMap((size) =>
              (['count', 'missing'] as const).map((mode) => (
                <div key={`${size}:${mode}`}>
                  <dt>
                    {size}-frame · {mode === 'count' ? 'Count dots' : `Missing from ${size}`}
                  </dt>
                  <dd>
                    {profile.best[`${size}:${mode}`] === undefined
                      ? '—'
                      : secondsLabel(profile.best[`${size}:${mode}`])}
                  </dd>
                </div>
              )),
            )}
          </dl>
        </section>
        {!arcade && <details className="card">
          <summary>Game settings</summary>
          <div className="settings">
            <FrameSettings value={profile} onChange={(changes) => {
              const edits = { ...pendingSettings.current, ...changes };
              let applied: FrameSettingsValue = { ...profile, ...edits };
              const warning = preferences.save((latest) => {
                applied = { ...latest, ...edits };
                return applied;
              });
              pendingSettings.current = warning ? edits : {};
              setProfile({ ...profile, ...(warning ? edits : applied) });
              setFrame(null);
              resetAnswer();
            }} />
          </div>
        </details>}
        {(profile.warning || preferences.warning) && <p role="status">{profile.warning || preferences.warning}</p>}
      </aside>
    </>
  );
}
