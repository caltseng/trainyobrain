import { useState } from 'react';
import { countFirstTries, describeCategory, gameCatalog, summarizeArcadeRuns, type ArcadeRun } from './arcade-stats.ts';
import { suggestPractice } from './practice-suggestion.ts';
import { DayButton, FirstTryChart, ProgressMetrics } from './StatsProgress.tsx';

export function MyProgress({ runs, allGames, initialRunId, playerId, chooseRun, openRun, openDay }: {
  runs: ArcadeRun[]; allGames: boolean; initialRunId: string | null; playerId: string;
  chooseRun: (id: string) => void;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
  openDay: (date: number, opener: HTMLButtonElement) => void;
}) {
  const [selectedId, setSelectedId] = useState(initialRunId);
  const selected = runs.find(({ id }) => id === selectedId) ?? runs.at(-1);
  if (!selected) return <section className="card progress-empty">
    <h3>Your progress starts here</h3>
    <p>Finish an Arcade game to see your score here.</p>
    <a className="stats-link" href="./?game=arcade">Play Arcade</a>
  </section>;

  const { firstTries } = selected;
  const correct = firstTries && countFirstTries(firstTries);
  const description = describeCategory(selected.category);
  const suggestion = suggestPractice(selected);
  const selectedNumber = runs.slice(0, runs.indexOf(selected) + 1)
    .filter(({ category }) => describeCategory(category)?.game === description?.game).length;
  const older = runs.filter((run) => run.category === selected.category && run.date < selected.date && run.firstTries);
  const previous = summarizeArcadeRuns(older);
  const previousAccuracy = previous.recorded ? previous.firstTry / previous.recorded : undefined;
  const accuracy = firstTries ? countFirstTries(firstTries) / firstTries.length : undefined;
  const answerPreview = selected.answers?.slice(0, 2);

  return <div className="progress-content" data-game={description?.game}>
    <ProgressMetrics runs={runs} allGames={allGames} selected={selected} />
    <div className="progress-top">
      <section className="card progress-result" aria-labelledby="progress-result-heading">
        <div className="progress-caption">
          <h3 id="progress-result-heading">{selected === runs.at(-1) ? 'Your latest game' : 'A past game'}</h3>
          <DayButton date={selected.date} openDay={openDay} />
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
    <FirstTryChart runs={runs} selected={selected} chooseRun={(id) => {
      setSelectedId(id);
      chooseRun(id);
    }} openDay={openDay}>
      {accuracy !== undefined && previousAccuracy !== undefined && <p className="stats-note progress-comparison">
        {accuracy < previousAccuracy ? 'A smaller share right on the first try than in earlier games at these settings.'
          : accuracy > previousAccuracy ? 'A bigger share right on the first try than in earlier games at these settings.'
            : 'Your first-try accuracy matches your earlier games at these settings.'}
      </p>}
    </FirstTryChart>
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
      <section className="card progress-recent" aria-labelledby="progress-recent-heading">
        <h3 id="progress-recent-heading">Recent play</h3>
        <ul role="list" className="stats-day-runs">
          {runs.slice(-5).reverse().map((run) => {
            const game = describeCategory(run.category);
            return <li key={run.id}>
              <div><strong>{game && gameCatalog[game.game].name}</strong>
                <p className="stats-note">{game?.label}</p>
                <DayButton date={run.date} openDay={openDay} /></div>
              <button type="button" onClick={(event) => openRun(run, event.currentTarget)}>
                {run.firstTries ? `${countFirstTries(run.firstTries)}/${run.firstTries.length} · ` : ''}View run
              </button>
            </li>;
          })}
        </ul>
      </section>
    </div>
  </div>;
}
