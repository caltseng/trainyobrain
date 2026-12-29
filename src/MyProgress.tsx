import { useState } from 'react';
import { countFirstTries, describeCategory, gameCatalog, summarizeArcadeRuns, type ArcadeRun } from './arcade-stats.ts';
import { suggestPractice } from './practice-suggestion.ts';

const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function MyProgress({ runs, allRuns, initialRunId, playerId, chooseRun, openRun, openDay }: {
  runs: ArcadeRun[]; allRuns: ArcadeRun[]; initialRunId: string | null; playerId: string;
  chooseRun: (id: string) => void;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
  openDay: (date: number, opener: HTMLButtonElement) => void;
}) {
  const [selectedId, setSelectedId] = useState(initialRunId);
  const selected = runs.find(({ id }) => id === selectedId) ?? runs.at(-1);
  const totals = summarizeArcadeRuns(allRuns);
  if (!selected) return <section className="card progress-empty">
    <h3>Your progress starts here</h3>
    <p>Finish an Arcade game to see your score here.</p>
    <a className="stats-link" href="./?game=arcade">Play Arcade</a>
  </section>;

  const { firstTries } = selected;
  const correct = firstTries && countFirstTries(firstTries);
  const description = describeCategory(selected.category);
  const suggestion = suggestPractice(selected);
  const comparable = runs.filter(({ category }) => category === selected.category).slice(-7);
  const selectedNumber = runs.indexOf(selected) + 1;
  const older = runs.filter((run) => run.category === selected.category && run.date < selected.date && run.firstTries);
  const previous = summarizeArcadeRuns(older);
  const previousAccuracy = previous.recorded ? previous.firstTry / previous.recorded : undefined;
  const accuracy = firstTries ? countFirstTries(firstTries) / firstTries.length : undefined;
  const answerPreview = selected.answers?.slice(0, 2);

  return <div className="progress-content" data-game={description?.game}>
    <div className="progress-top">
      <section className="card progress-result" aria-labelledby="progress-result-heading">
        <div className="progress-caption">
          <h3 id="progress-result-heading">{selected === runs.at(-1) ? 'Your latest game' : 'A past game'}</h3>
          <button type="button" className="stats-date" aria-label={`Games played on ${shortDate.format(selected.date)}`}
            onClick={(event) => openDay(selected.date, event.currentTarget)}>
            <time dateTime={new Date(selected.date).toISOString()}>{shortDate.format(selected.date)}</time>
          </button>
        </div>
        {firstTries ? <>
          <p className="progress-score" aria-live="polite" aria-atomic="true"
            aria-label={`${correct} out of ${firstTries.length} right on the first try`}>
            <strong>{correct}</strong><span> / {firstTries.length}</span>
          </p>
          <p className="progress-score-label">Right on the first try</p>
          {firstTries.length <= 12 ? <div className="progress-dots" aria-hidden="true">
            {firstTries.map((firstTry, index) => <span key={index} data-correct={firstTry}>{firstTry ? '\u2713' : '\u00b7'}</span>)}
          </div> : <div className="progress-score-track" aria-hidden="true">
            <span style={{ width: `${(accuracy ?? 0) * 100}%` }} />
          </div>}
          <p className="stats-note">{correct} right away. {firstTries.length - (correct ?? 0)} needed another try.</p>
          <p className="progress-encouragement">{correct === firstTries.length
            ? 'Every question, first try!' : "Let's keep practicing."}</p>
        </> : <>
          <p className="progress-encouragement">You finished {selected.times.length} {selected.times.length === 1 ? 'question' : 'questions'}.</p>
          <p className="stats-note">First-try scores were not saved for this game.</p>
        </>}
        <button type="button" className="progress-text-button"
          onClick={(event) => openRun(selected, event.currentTarget)}>{selected.answers ? 'Look at your answers' : 'See this game'}</button>
      </section>
      {suggestion && <section className="card progress-next" aria-labelledby="progress-next-heading">
        <div>
          <p className="progress-eyebrow">A small next step</p>
          <h3 id="progress-next-heading">Try it without the timer.</h3>
          <p>Practice {gameCatalog[suggestion.game].name}. Take as long as you need.</p>
          <p className="stats-note">{suggestion.label} · Untimed Practice</p>
        </div>
        <a className="progress-practice" href={`./?practice=${selected.id}&player=${playerId}`}>Let's practice</a>
      </section>}
    </div>
    <section className="card progress-history" aria-labelledby="progress-history-heading">
      <h3 id="progress-history-heading">Your last {comparable.length} {comparable.length === 1 ? 'game' : 'games'} at these settings</h3>
      <p className="stats-note">{description && gameCatalog[description.game].name} · {description?.label}</p>
      <ol className="progress-chart" aria-label="First-try scores, oldest first">
        {comparable.map((run) => {
          const score = run.firstTries && countFirstTries(run.firstTries);
          const label = run.firstTries ? `${score}/${run.firstTries.length}` : 'Not saved';
          return <li key={run.id}>
            <button type="button" className="progress-select" aria-pressed={run.id === selected.id}
              aria-label={`${fullDate.format(run.date)}, first-try score ${label}`}
              onClick={() => {
                setSelectedId(run.id);
                chooseRun(run.id);
              }}>
              <strong>{label}</strong>
              <span className="progress-chart-track" aria-hidden="true">
                {run.firstTries && <span style={{ height: `${(score ?? 0) / run.firstTries.length * 100}%` }} />}
              </span>
            </button>
            <button type="button" className="stats-date" aria-label={`Games played on ${shortDate.format(run.date)}`}
              onClick={(event) => openDay(run.date, event.currentTarget)}>
              <time dateTime={new Date(run.date).toISOString()}>{shortDate.format(run.date)}</time>
            </button>
          </li>;
        })}
      </ol>
      {accuracy !== undefined && previousAccuracy !== undefined && <p className="stats-note progress-comparison">
        {accuracy < previousAccuracy ? 'This game needed more retries than your earlier games at these settings.'
          : accuracy > previousAccuracy ? 'More questions right on the first try than your earlier games at these settings.'
            : 'Your first-try score matches your earlier games at these settings.'}
      </p>}
      {comparable.some(({ firstTries }) => !firstTries) && <p className="stats-note">Some older games have no saved first-try score.</p>}
    </section>
    <div className="progress-bottom">
      <section className="card progress-review" aria-labelledby="progress-review-heading">
        <h3 id="progress-review-heading">Let's look at this game</h3>
        {answerPreview ? <ol className="progress-answer-preview">
          {answerPreview.map((steps, index) => <li key={index}>
            <strong>Question {index + 1}</strong>
            {steps.map(({ prompt, submitted, correct }, step) => <div key={step}>
              <p>{prompt}</p>
              <p className="stats-note">You tried {submitted}{correct !== undefined && ` · Answer: ${correct}`}</p>
            </div>)}
          </li>)}
        </ol> : <p className="stats-note">Answer details were not saved for this game.</p>}
        <button type="button" className="progress-text-button" aria-label={`Review run #${selectedNumber}`}
          onClick={(event) => openRun(selected, event.currentTarget)}>
          {answerPreview ? `See all ${selected.times.length} ${selected.times.length === 1 ? 'answer' : 'answers'}` : 'See this game'}
        </button>
      </section>
      <section className="card progress-totals" aria-labelledby="progress-totals-heading">
        <h3 id="progress-totals-heading">Look how much you've played.</h3>
        <p className="stats-note">All your saved Arcade games in this browser.</p>
        <dl>
          <div><dt>games finished</dt><dd>{allRuns.length}</dd></div>
          <div><dt>questions</dt><dd>{totals.rounds}</dd></div>
          <div><dt>game types</dt><dd>{totals.byGame.size}</dd></div>
        </dl>
      </section>
    </div>
  </div>;
}
