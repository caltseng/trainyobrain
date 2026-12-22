import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Celebration } from './Celebration.tsx';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';
import {
  checkFrameAnswer,
  choices,
  generateFrame,
  frameAnswer,
  isFrameMode,
  frameModes,
  readFrameProfile,
  recordFrameAnswer,
  saveFrameProfile,
  type CorrectAnswer,
  type Frame,
  type FrameMode,
  type FrameSize,
} from './ten-frame.ts';
import { secondsLabel, type BestTimes } from './timing.ts';

export function TenFrame() {
  const [profile, setProfile] = useState(readFrameProfile);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [answer, setAnswer] = useState<CorrectAnswer | null>(null);
  const [feedback, setFeedback] = useState('');
  const [retried, setRetried] = useState(false);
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
      started.current = performance.now();
    }
  }, [frame]);

  useLayoutEffect(() => {
    if (answer) choicesRef.current?.focus({ preventScroll: true });
  }, [answer]);

  useEffect(() => {
    if (!answer || !frame) return;
    const timer = window.setTimeout(() => {
      advancing.current = true;
      setFrame(generateFrame(profile.mode, profile.size, frame.count));
      resetAnswer();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [answer, frame, profile.mode, profile.size]);

  function persist(changes: { mode?: FrameMode; size?: FrameSize } = {}, updateBest = (best: BestTimes) => best) {
    const saved = readFrameProfile();
    const latest = profile.warning || saved.warning ? profile : saved;
    const next = { mode: latest.mode, size: latest.size, ...changes, best: updateBest(latest.best) };
    const warning = saveFrameProfile(next) ? '' : 'This browser cannot save your progress.';
    setProfile({ ...profile, ...changes, best: next.best, warning });
  }

  function resetAnswer() {
    setAnswer(null);
    setFeedback('');
    setRetried(false);
  }

  function pick(count: number) {
    if (!frame || answer) return;
    const result = checkFrameAnswer(frame, count, started.current, !retried);
    if (!result.correct) {
      setFeedback('Not quite. Try another number!');
      setRetried(true);
      return;
    }
    setAnswer(result);
    setFeedback(`Nice! ${secondsLabel(result.elapsed)}${result.quick ? ' \u2605 Quick answer!' : ''}`);
    if (result.firstTry) persist({}, (best) => recordFrameAnswer(best, frame, result));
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
        className="play-area ten-frame"
        aria-labelledby="frame-prompt"
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && event.repeat) event.preventDefault();
        }}
      >
        <h2 id="frame-prompt">
          {profile.mode === 'missing' ? `How many more make ${profile.size}?` : 'How many dots?'}
        </h2>
        {answer && <Celebration />}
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
              {filled ? <span className="frame-dot" /> : answer ? <span className="frame-dot missing" /> : null}
            </div>
          ))}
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
            <strong className="celebrate">
              {frame?.count} + {answer.missing} = {profile.size}
            </strong>
          )}
          {feedback && <span>{feedback}</span>}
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
        <details className="card">
          <summary>Game settings</summary>
          <div className="settings">
            <label>
              Frame size
              <select
                value={profile.size}
                onChange={(event) => {
                  const size = Number(event.target.value);
                  if (size !== 5 && size !== 10) throw new Error(`Unknown frame size: ${size}`);
                  persist({ size });
                  setFrame(null);
                  resetAnswer();
                }}
              >
                <option value="5">Five-frame</option>
                <option value="10">Ten-frame</option>
              </select>
            </label>
            <label>
              Question
              <select
                value={profile.mode}
                onChange={(event) => {
                  const mode = event.target.value;
                  if (!isFrameMode(mode)) throw new Error(`Unknown frame mode: ${mode}`);
                  persist({ mode });
                  setFrame(null);
                  resetAnswer();
                }}
              >
                {Object.entries(frameModes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {id === 'missing' ? `Missing from ${profile.size}` : label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <details className="card help">
          <summary>How to play</summary>
          <p>
            Choose a five-frame or ten-frame and count dots or find how many are missing. A correct answer starts the
            next frame.
          </p>
          <p>
            There is no time limit. A right answer on your first try can set a best time. Under 3 seconds earns a star!
          </p>
          <p>Use Tab and Enter, or press 1–9 or T for ten while a number button is focused.</p>
        </details>
        {profile.warning && <p role="status">{profile.warning}</p>}
      </aside>
    </>
  );
}
