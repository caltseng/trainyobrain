import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  checkFrameAnswer,
  choices,
  generateFrame,
  isLayout,
  layouts,
  readFrameProfile,
  recordFrameAnswer,
  saveFrameProfile,
  type CorrectAnswer,
  type Frame,
  type Layout,
} from './ten-frame.ts';
import { secondsLabel, type BestTimes } from './timing.ts';

const emptyFrame = Array<boolean>(10).fill(false);

export function TenFrame() {
  const [profile, setProfile] = useState(readFrameProfile);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [answer, setAnswer] = useState<CorrectAnswer | null>(null);
  const [feedback, setFeedback] = useState('');
  const [retried, setRetried] = useState(false);
  const started = useRef(0);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (frame) {
      firstChoice.current?.focus();
      started.current = performance.now();
    }
  }, [frame]);

  useLayoutEffect(() => {
    if (answer) nextButton.current?.focus();
  }, [answer]);

  function persist(changeLayout?: Layout, updateBest = (best: BestTimes) => best) {
    const saved = readFrameProfile();
    const latest = profile.warning || saved.warning ? profile : saved;
    const next = { layout: changeLayout ?? latest.layout, best: updateBest(latest.best) };
    const warning = saveFrameProfile(next) ? '' : 'This browser cannot save your progress.';
    setProfile({ best: next.best, layout: changeLayout ?? profile.layout, warning });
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
    if (result.firstTry) persist(undefined, (best) => recordFrameAnswer(best, frame, result));
  }

  function quickPick(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const number = event.key.toLowerCase() === 't' ? 10 : /^[0-9]$/.test(event.key) ? Number(event.key) : null;
    if (number === null) return;
    event.preventDefault();
    if (!event.repeat) pick(number);
  }

  function rowLabel(offset: number) {
    return frame?.cells.slice(offset, offset + 5).map((filled) => filled ? 'dot' : 'empty').join(', ');
  }

  return (
    <>
      <section
        className="play-area ten-frame"
        aria-labelledby="frame-prompt"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
        }}
      >
        <h2 id="frame-prompt">How many dots?</h2>
        <div
          id="dot-frame"
          className="dot-frame"
          role="img"
          aria-label={frame ? `Ten frame. Top: ${rowLabel(0)}. Bottom: ${rowLabel(5)}.` : 'Ten frame not started'}
        >
          {(frame?.cells ?? emptyFrame).map((filled, index) => (
            <div className="frame-cell" key={index} aria-hidden="true">
              {filled ? <span className="frame-dot" /> : answer ? <span className="frame-dot missing" /> : null}
            </div>
          ))}
        </div>
        <div className="frame-choices" role="group" aria-label="Number choices" onKeyDown={quickPick}>
          {choices.map((count) => (
            <button
              key={count}
              type="button"
              ref={count === 0 ? firstChoice : undefined}
              aria-describedby={count === 0 ? 'dot-frame' : undefined}
              disabled={!frame || answer !== null}
              data-correct={answer !== null && count === frame?.count}
              onClick={() => pick(count)}
            >
              {count}
            </button>
          ))}
        </div>
        <div className="frame-feedback" role="status">
          {answer && <strong>{frame?.count} + {answer.missing} = 10</strong>}
          {feedback && <span>{feedback}</span>}
        </div>
        <button
          type="button"
          className="primary frame-next"
          ref={nextButton}
          disabled={frame !== null && answer === null}
          onClick={() => {
            setFrame(generateFrame(profile.layout, frame?.count));
            resetAnswer();
          }}
        >
          {frame ? 'Next frame' : 'Start'}
        </button>
      </section>
      <aside className="side">
        <section className="score card" aria-label="My best times">
          <h2>My best times</h2>
          <dl className="records">
            {(['rows', 'scattered'] as const).map((pattern) => (
              <div key={pattern}>
                <dt>{layouts[pattern]}</dt>
                <dd>{profile.best[pattern] === undefined ? '—' : secondsLabel(profile.best[pattern])}</dd>
              </div>
            ))}
          </dl>
        </section>
        <details className="card">
          <summary>Game settings</summary>
          <div className="settings">
            <label>
              Frame layout
              <select value={profile.layout} onChange={(event) => {
                const layout = event.target.value;
                if (!isLayout(layout)) throw new Error(`Unknown frame layout: ${layout}`);
                persist(layout);
                setFrame(null);
                resetAnswer();
              }}>
                {Object.entries(layouts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
        </details>
        <details className="card help">
          <summary>How to play</summary>
          <p>Pick the number of dots you see. Try to spot groups of dots instead of counting them one by one.</p>
          <p>There is no time limit. A right answer on your first try can set a best time. Under 3 seconds earns a star!</p>
          <p>Use Tab and Enter, or press 0–9 or T for ten while a number button is focused.</p>
        </details>
        {profile.warning && <p role="status">{profile.warning}</p>}
      </aside>
    </>
  );
}
