import type { ReactNode } from 'react';
import {
  bestSavedScore, countFirstTries, describeCategory, gameCatalog, gameIds, recentRunLimit,
  recordedDayStreak, summarizeArcadeRuns, type ArcadeRun,
} from './arcade-stats.ts';

const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const calendarDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });

export function ProgressMetrics({ runs, allGames, selected }: {
  runs: ArcadeRun[]; allGames: boolean; selected?: ArcadeRun;
}) {
  const { rounds, firstTry, recorded, byGame } = summarizeArcadeRuns(runs);
  const best = selected && bestSavedScore(runs, selected.category);
  const settings = selected && describeCategory(selected.category)?.label;
  const streak = recordedDayStreak(runs);
  return <section className="stats-progress-metrics" aria-label="Saved progress">
    <dl className="stats-times">
      <div><dt>Questions solved</dt><dd>{rounds}</dd>
        <dd className="stats-metric-note">{runs.length} saved {runs.length === 1 ? 'run' : 'runs'}</dd></div>
      <div><dt>Right first time</dt><dd>{recorded ? percent.format(firstTry / recorded) : 'Not recorded'}</dd>
        <dd className="stats-metric-note">{recorded ? `${firstTry} of ${recorded} recorded` : 'No saved first-try scores'}
          {recorded > 0 && recorded < rounds && ` (${recorded} of ${rounds} questions covered)`}</dd></div>
      {allGames ? <div><dt>Games explored</dt><dd>{byGame.size} of {gameIds.length}</dd>
        <dd className="stats-metric-note">Game types in saved runs</dd></div>
        : <div><dt>Best saved score</dt><dd>{best ? `${best.correct}/${best.recorded}` : 'Not recorded'}</dd>
          {settings && <dd className="stats-metric-note">{settings}</dd>}</div>}
      <div><dt>Recorded-day streak</dt><dd>{streak} {streak === 1 ? 'day' : 'days'}</dd>
        <dd className="stats-metric-note">Consecutive local days through today or yesterday</dd></div>
    </dl>
    <p className="stats-note">Stats use the {recentRunLimit} latest unstarred runs and all starred runs, not all-time totals.</p>
  </section>;
}

export function DayButton({ date, openDay }: {
  date: number; openDay: (date: number, opener: HTMLButtonElement) => void;
}) {
  return <button type="button" className="stats-date" aria-label={`Games played on ${calendarDate.format(date)}`}
    onClick={(event) => openDay(date, event.currentTarget)}>
    <time dateTime={new Date(date).toISOString()}>{shortDate.format(date)}</time>
  </button>;
}

export function FirstTryChart({ runs, selected, chooseRun, openDay, children }: {
  runs: ArcadeRun[]; selected: ArcadeRun; chooseRun: (id: string) => void;
  openDay: (date: number, opener: HTMLButtonElement) => void;
  children?: ReactNode;
}) {
  const comparable = runs.filter(({ category }) => category === selected.category).slice(-7);
  const description = describeCategory(selected.category);
  const best = bestSavedScore(runs, selected.category);
  return <section className="card progress-history" aria-labelledby="progress-history-heading">
    <h3 id="progress-history-heading">Your last {comparable.length} {comparable.length === 1 ? 'game' : 'games'} at these settings</h3>
    <p className="stats-note">{description && `${gameCatalog[description.game].name} · ${description.label}`}</p>
    <ol className="progress-chart" aria-label="First-try scores, oldest first" role="list">
      {comparable.map((run) => {
        const score = run.firstTries && countFirstTries(run.firstTries);
        const label = run.firstTries ? `${score}/${run.firstTries.length}` : 'Not saved';
        return <li key={run.id}>
          <button type="button" className="progress-select" aria-pressed={run.id === selected.id}
            aria-label={`${fullDate.format(run.date)}, first-try score ${label}`} onClick={() => chooseRun(run.id)}>
            <strong>{label}</strong>
            <span className="progress-chart-track" aria-hidden="true">
              {run.firstTries && <span style={{ height: `${(score ?? 0) / run.firstTries.length * 100}%` }} />}
            </span>
          </button>
          <DayButton date={run.date} openDay={openDay} />
        </li>;
      })}
    </ol>
    <p className="stats-note progress-comparison">
      {best ? <>Best saved score at these settings: <strong>{best.correct}/{best.recorded}</strong></>
        : 'No saved first-try scores at these settings.'}
    </p>
    {best && comparable.some(({ firstTries }) => !firstTries) && <p className="stats-note">Some games have no saved first-try score.</p>}
    {children}
  </section>;
}
