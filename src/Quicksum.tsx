import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Celebration } from './Celebration.tsx';
import { addendCounts, defaultQuicksumSettings, generateQuicksum, largestMaximum } from './quicksum.ts';
import { secondsLabel, timeSince } from './timing.ts';

export function Quicksum() {
  const [settings, setSettings] = useState(defaultQuicksumSettings);
  const [draft, setDraft] = useState(settings);
  const [problem, setProblem] = useState(() => generateQuicksum(settings));
  const [incorrect, setIncorrect] = useState(false);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const started = useRef(0);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  const pressedProblem = useRef<typeof problem | null>(null);
  const solved = elapsed !== null;

  useLayoutEffect(() => {
    pressedProblem.current = null;
    started.current = performance.now();
    if (focusNext.current) firstChoice.current?.focus();
    focusNext.current = false;
  }, [problem]);

  useLayoutEffect(() => {
    if (solved) feedback.current?.focus();
  }, [solved]);

  function start(nextSettings: typeof settings) {
    focusNext.current = true;
    setProblem(generateQuicksum(nextSettings));
    setIncorrect(false);
    setElapsed(null);
  }

  useEffect(() => {
    if (!solved) return;
    const timer = window.setTimeout(() => start(settings), 900);
    return () => window.clearTimeout(timer);
  }, [solved, settings]);

  return (
    <>
      <section
        className="play-area quicksum"
        aria-labelledby="quicksum-prompt"
        onKeyDown={(event) => {
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
        }}
      >
        <h2 id="quicksum-prompt">Add the numbers</h2>
        <div className="equation quicksum-problem" id="quicksum-numbers">
          <strong>{problem.numbers.join(' + ')}</strong>
        </div>
        {solved && <Celebration />}
        <div className="frame-choices quicksum-choices" role="group" aria-label="Answer choices">
          {problem.choices.map((choice, index) => (
            <button
              key={index}
              type="button"
              ref={index === 0 ? firstChoice : undefined}
              aria-describedby={index === 0 ? 'quicksum-numbers' : undefined}
              disabled={solved}
              data-correct={solved && choice === problem.total}
              onPointerDown={() => {
                pressedProblem.current = problem;
              }}
              onClick={(event) => {
                if (solved || (event.detail !== 0 && pressedProblem.current !== problem)) return;
                if (choice === problem.total) setElapsed(timeSince(started.current));
                else setIncorrect(true);
              }}
            >
              {choice}
            </button>
          ))}
        </div>
        <div className="frame-feedback" role="status" tabIndex={-1} ref={feedback}>
          {solved ? (
            <>
              <strong className="celebrate">Correct!</strong>
              <span>{secondsLabel(elapsed)}</span>
            </>
          ) : incorrect ? (
            'Not quite. Try another answer.'
          ) : (
            ''
          )}
        </div>
      </section>
      <aside className="side">
        <details className="card">
          <summary>Game settings</summary>
          <form
            className="settings"
            onSubmit={(event) => {
              event.preventDefault();
              start(draft);
              setSettings(draft);
            }}
          >
            <label>
              Numbers to add
              <select
                value={draft.addends}
                onChange={(event) => setDraft({ ...draft, addends: Number(event.target.value) })}
              >
                {addendCounts.map((count) => (
                  <option key={count}>{count}</option>
                ))}
              </select>
            </label>
            <label>
              Maximum number
              <input
                type="number"
                min={1}
                max={largestMaximum}
                step={1}
                required
                value={Number.isNaN(draft.maximum) ? '' : draft.maximum}
                onChange={(event) => setDraft({ ...draft, maximum: event.target.valueAsNumber })}
              />
            </label>
            <button type="submit">Apply settings</button>
          </form>
        </details>
      </aside>
    </>
  );
}
