import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createBarModel } from 'graphiti/bars';
import {
  averageTime, countFirstTries, describeCategory, gameCatalog, gameIds, loadArcadeHistory, resetArcadeHistory,
  summarizeArcadeRuns, usualTime, type ArcadeRun, type GameId,
} from './arcade-stats.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';
import { suggestPractice } from './practice-suggestion.ts';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const runTime = (ms: number) => `${timeNumber.format(ms / 1000)} s`;
const scoreLabel = (correct: number, recorded: number) => recorded ? `${correct}/${recorded}` : 'Unavailable';
const accuracyLabel = (correct: number, recorded: number) => recorded ? percent.format(correct / recorded) : 'Unavailable';
const roundsLabel = (count: number) => `${count} ${count === 1 ? 'round' : 'rounds'}`;
const runsLabel = (count: number) => `${count} ${count === 1 ? 'run' : 'runs'}`;
type Categories = NonNullable<ReturnType<typeof loadArcadeHistory>['history']>['categories'];

function SettingsTimes({ stats }: { stats: Categories[string] }) {
  return (
    <dl className="stats-times">
      <div><dt>Fastest average</dt><dd>{runTime(stats.bestAverage)}</dd></div>
      <div><dt>Typical average</dt><dd>{runTime(usualTime(stats.recentAverages))}</dd></div>
      <div><dt>Fastest question</dt><dd>{runTime(stats.fastestQuestion)}</dd></div>
      <div><dt>Runs</dt><dd>{stats.count}</dd></div>
    </dl>
  );
}

function runBars(runs: readonly ArcadeRun[]) {
  const groups = new Map<string, { id: string; label: string; value: number; display: string }[]>();
  for (const run of runs) {
    const value = averageTime(run.times);
    const group = groups.get(run.category) ?? [];
    group.push({ id: run.id, label: run.id, value, display: runTime(value) });
    groups.set(run.category, group);
  }
  const bars = new Map<string, { fraction: number | null; display: string }>();
  for (const records of groups.values()) {
    const model = createBarModel({ records, domain: [0, Math.max(...records.map(({ value }) => value))] });
    if (!model.ok) {
      for (const { id, display } of records) bars.set(id, { fraction: null, display });
      continue;
    }
    for (const { record, fraction } of model.value.rows) bars.set(record.id, { fraction, display: record.display });
  }
  return bars;
}

function RecentRuns({ runs, categories, finishRun, openRun }: {
  runs: ArcadeRun[]; categories: Categories; finishRun?: ArcadeRun;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
}) {
  const [selectedId, setSelectedId] = useState(finishRun?.id ?? runs.at(-1)?.id);
  const finishRow = useRef<HTMLLIElement>(null);
  const bars = useMemo(() => runBars(runs), [runs]);
  const selected = runs.find(({ id }) => id === selectedId) ?? runs[runs.length - 1];
  const settings = categories[selected.category];
  const scrollable = runs.length > 4;

  useLayoutEffect(() => { finishRow.current?.scrollIntoView({ block: 'nearest' }); }, []);

  return (
    <div className="stats-history">
      <section className="stats-chart" aria-labelledby="stats-chart-heading">
        <h3 id="stats-chart-heading">Recent runs</h3>
        <p id="stats-chart-hint" className="stats-note">
          {runsLabel(runs.length)}{scrollable && ' · Scroll to see more'}. Bar lengths compare runs with the same settings only.
        </p>
        <div className="stats-chart-viewport" role={scrollable ? 'region' : undefined}
          aria-label={scrollable ? 'Scrollable run history' : undefined}
          aria-describedby={scrollable ? 'stats-chart-hint' : undefined} tabIndex={scrollable ? 0 : undefined}>
          <ol className="stats-run-list" aria-label="Recent runs" role="list">
            {runs.map((run, index) => {
              const { id, date, category, times, firstTries } = run;
              const description = describeCategory(category)?.label;
              const bar = bars.get(id);
              const display = bar?.display ?? runTime(averageTime(times));
              const number = index + 1;
              return (
                <li key={id} ref={id === finishRun?.id ? finishRow : undefined}>
                  <div className="stats-run-date">
                    <strong>#{number}</strong> · <time dateTime={new Date(date).toISOString()}>{dateLabel.format(date)}</time>
                    <div><span className="stats-run-settings">{description}</span> · <span className="stats-run-rounds">{roundsLabel(times.length)}</span></div>
                    <div className="stats-score">First try: {firstTries ? scoreLabel(countFirstTries(firstTries), firstTries.length) : 'Unavailable'}</div>
                  </div>
                  <button type="button" className="stats-bar" aria-current={id === selected.id || undefined}
                    aria-label={`Select run #${number}, ${description}, ${display} per question`} onClick={() => setSelectedId(id)}>
                    <span className="stats-bar-track" aria-hidden="true">
                      {bar?.fraction != null && <span className="stats-bar-fill" style={{ width: `${bar.fraction * 100}%` }} />}
                    </span>
                    <span className="stats-bar-time" aria-hidden="true">{display}</span>
                  </button>
                  <button type="button" className="stats-more" aria-label={`More Stats for run #${number}`}
                    onClick={(event) => {
                      setSelectedId(id);
                      openRun(run, event.currentTarget);
                    }}>More Stats</button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
      <section aria-labelledby="stats-settings-heading">
        <h3 id="stats-settings-heading">Same-settings stats</h3>
        <div aria-live="polite" aria-atomic="true">
          <p className="stats-note">Run #{runs.indexOf(selected) + 1} · {describeCategory(selected.category)?.label}</p>
          <SettingsTimes stats={settings} />
        </div>
        <details className="stats-info">
          <summary>About these stats</summary>
          <p>Run averages are per question. Typical is the median of up to 10 recent run averages with the same settings.</p>
        </details>
      </section>
    </div>
  );
}

function RunDetail({ run, number, back }: { run: ArcadeRun; number: number; back: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const description = describeCategory(run.category);
  const suggestion = suggestPractice(run);
  const { firstTries, times } = run;
  const correct = firstTries ? countFirstTries(firstTries) : 0;
  const recorded = firstTries?.length ?? 0;
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return (
    <section className="stats-page stats-detail" data-game={description?.game} aria-labelledby="stats-run-heading">
      <header className="card stats-overview">
        <button type="button" onClick={back}>Back to Stats</button>
        <h2 id="stats-run-heading" ref={heading} tabIndex={-1}>More Stats: Run #{number}</h2>
        <p className="stats-note">{description && gameCatalog[description.game].name} · {description?.label} · {dateLabel.format(run.date)}</p>
      </header>
      <section className="card stats-overview stats-run-summary" aria-labelledby="stats-run-summary-heading">
        <h3 id="stats-run-summary-heading">Run summary</h3>
        <dl className="stats-times">
          <div><dt>First-try score</dt><dd>{scoreLabel(correct, recorded)}</dd></div>
          <div><dt>First-try accuracy</dt><dd>{accuracyLabel(correct, recorded)}</dd></div>
          <div><dt>Avg. time per question</dt><dd>{runTime(averageTime(times))}</dd></div>
          <div><dt>Fastest question</dt><dd>{runTime(Math.min(...times))}</dd></div>
          <div><dt>Total time</dt><dd>{runTime(times.reduce((sum, time) => sum + time, 0))}</dd></div>
        </dl>
        {suggestion && <>
          <button type="button" className="primary" aria-expanded={expanded} aria-controls="stats-practice"
            onClick={() => setExpanded(!expanded)}>Suggest practice</button>
          <section id="stats-practice" className="stats-practice" aria-labelledby="stats-practice-heading" hidden={!expanded}>
            <h4 id="stats-practice-heading">Suggested practice: {gameCatalog[suggestion.game].name}</h4>
            <p className="stats-note">From run #{number} · {description?.label}</p>
            <p>{suggestion.reason}</p>
            <dl className="stats-times">
              <div><dt>Difficulty</dt><dd>{suggestion.difficulty}</dd></div>
              <div><dt>Settings</dt><dd>{suggestion.label}</dd></div>
              <div><dt>Mode</dt><dd>Untimed Practice</dd></div>
            </dl>
            <a className="stats-link" href={`./?practice=${run.id}`}>Use these settings</a>
          </section>
        </>}
      </section>
      <section className="card stats-overview" aria-labelledby="stats-questions-heading">
        <h3 id="stats-questions-heading">Questions</h3>
        <ol className="stats-round-times">
          {times.map((time, index) => {
            const firstTry = firstTries?.[index];
            return <li key={index}>
              <strong>Question {index + 1}</strong><span>{runTime(time)}</span>
              <span className={firstTry === true ? 'stats-score' : firstTry === false ? 'stats-retry' : undefined}>
                {firstTry === true ? 'First try' : firstTry === false ? 'Needed a retry' : 'First try unavailable'}
              </span>
            </li>;
          })}
        </ol>
      </section>
    </section>
  );
}

export function ArcadeStats({ initialGame, initialRunId }: { initialGame?: GameId; initialRunId: string | null }) {
  const [{ history, warning }, setHistory] = useState(() => loadArcadeHistory());
  const readDetailId = () => new URLSearchParams(window.location.search).get('detail');
  const [detailId, setDetailId] = useState(readDetailId);
  const detail = history?.recent.find(({ id }) => id === detailId);
  const [gameChoice, setGameChoice] = useState(detail ? describeCategory(detail.category)?.game : initialGame);
  const [finishId, setFinishId] = useState(detail?.id ?? initialRunId);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const overview = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<{ opener: HTMLButtonElement; viewport: HTMLElement | null; listTop: number; pageTop: number }>(null);
  const player = currentPlayer();

  useLayoutEffect(() => {
    const onPopState = () => setDetailId(readDetailId());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useLayoutEffect(() => {
    if (detailId || !returnTo.current) return;
    const { opener, viewport, listTop, pageTop } = returnTo.current;
    if (viewport) viewport.scrollTop = listTop;
    opener.focus({ preventScroll: true });
    window.scrollTo({ top: pageTop, behavior: 'instant' });
  }, [detailId]);

  function openRun(run: ArcadeRun, opener: HTMLButtonElement) {
    const viewport = opener.closest<HTMLElement>('.stats-chart-viewport');
    returnTo.current = { opener, viewport, listTop: viewport?.scrollTop ?? 0, pageTop: window.scrollY };
    const url = new URL(window.location.href);
    url.searchParams.set('detail', run.id);
    window.history.pushState({ fromStats: true }, '', url);
    setDetailId(run.id);
  }

  function back() {
    if (window.history.state?.fromStats) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('detail');
    window.history.replaceState(window.history.state, '', url);
    setDetailId(null);
    requestAnimationFrame(() => overview.current?.focus());
  }
  async function resetStats() {
    const name = player?.name;
    const question = name
      ? `Reset ${name}'s arcade stats? This permanently deletes ${name}'s finished runs and arcade best times in this browser. Practice records, settings and other players' stats stay.`
      : 'Reset arcade stats? This permanently deletes finished runs and arcade best times in this browser. Practice records and settings will stay.';
    if (!window.confirm(question)) return;
    setResetting(true);
    setResetMessage('');
    const result = await resetArcadeHistory();
    if (!result.warning) {
      setHistory(loadArcadeHistory());
      setGameChoice(undefined);
      setFinishId(null);
    }
    setResetMessage(result.warning || 'Arcade stats reset.');
    setResetting(false);
  }
  const latestGame = describeCategory(history?.recent[0]?.category ?? '')?.game;
  const pastGame = describeCategory(Object.keys(history?.categories ?? {})[0] ?? '')?.game;
  const game = gameChoice ?? latestGame ?? pastGame ?? gameIds[0];
  const totals = useMemo(() => summarizeArcadeRuns(history?.recent ?? []), [history]);
  const recent = useMemo(
    () => (history?.recent.filter(({ category }) => describeCategory(category)?.game === game) ?? []).reverse(),
    [history, game],
  );
  const recentSettings = new Set(recent.map(({ category }) => category));
  const pastSettings = Object.entries(history?.categories ?? {}).flatMap(([category, stats]) => {
    const description = describeCategory(category);
    return description?.game === game && !recentSettings.has(category) ? [{ category, stats, label: description.label }] : [];
  });

  const detailNumber = detail && history?.recent.filter(({ category }) =>
    describeCategory(category)?.game === describeCategory(detail.category)?.game).reverse().findIndex(({ id }) => id === detail.id);

  return (<>
    <section className="stats-page" aria-labelledby="stats-heading" hidden={detailId !== null}>
      <header className="stats-header">
        <h2 id="stats-heading" ref={overview} tabIndex={-1}>Arcade Stats</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        <a className="stats-link" href="./">Back to lobby</a>
      </header>
      {!history ? <p role="status">{warning}</p> : (
        <div className="stats-layout">
          <section className="card stats-overview" aria-labelledby="stats-overview-heading">
            <h3 id="stats-overview-heading">All games overview</h3>
            <dl className="stats-times">
              <div><dt>Games played</dt><dd>{totals.byGame.size} of {gameIds.length}</dd></div>
              <div><dt>Total runs</dt><dd>{history.recent.length}</dd></div>
              <div><dt>Total rounds</dt><dd>{totals.rounds}</dd></div>
              <div><dt>Time in rounds</dt><dd>{runTime(totals.milliseconds)}</dd></div>
              <div><dt>Avg. time per question</dt><dd>{totals.average === null ? '—' : runTime(totals.average)}</dd></div>
              <div><dt>Total first-try score</dt><dd>{scoreLabel(totals.firstTry, totals.recorded)}</dd></div>
              <div><dt>First-try accuracy</dt><dd>{accuracyLabel(totals.firstTry, totals.recorded)}</dd></div>
            </dl>
            <p className="stats-note">Based on runs saved in Recent runs.</p>
            {totals.scoredRuns < history.recent.length && <p className="stats-note">
              First-try coverage: {totals.recorded} of {totals.rounds} questions across {totals.scoredRuns} of {history.recent.length} runs.
            </p>}
          </section>
          <div className="stats-game-column">
            <div className="stats-filters">
              <label>Pick a game to see its runs
                <select value={game} onChange={(event) => {
                  const value = event.target.value;
                  setGameChoice(gameIds.find((id) => id === value));
                  setFinishId(null);
                }}>
                  {gameIds.map((id) => {
                    const counts = totals.byGame.get(id);
                    return <option key={id} value={id}>{gameCatalog[id].name} — {counts
                      ? `${runsLabel(counts.runs)} · ${roundsLabel(counts.rounds)}` : 'No runs yet'}</option>;
                  })}
                </select>
              </label>
            </div>
            <section className="card stats-game" data-game={game} aria-label={gameCatalog[game].name}>
              {recent.length ? (
                <RecentRuns key={game} runs={recent} categories={history.categories}
                  finishRun={recent.find(({ id }) => id === (detailId ?? finishId))} openRun={openRun} />
              ) : (
                <p className="stats-note">{pastSettings.length ? 'No retained runs' : 'No runs yet'} for {gameCatalog[game].name}. <a className="stats-link" href="./?game=arcade">Play Arcade</a></p>
              )}
              {pastSettings.length > 0 && (
                <details className="stats-info">
                  <summary>Stats for settings without recent runs</summary>
                  {pastSettings.map(({ category, stats, label }) => (
                    <section key={category} aria-label={label}>
                      <h4>{label}</h4>
                      <SettingsTimes stats={stats} />
                    </section>
                  ))}
                </details>
              )}
            </section>
          </div>
        </div>
      )}
      <footer className="stats-footer">
        <button type="button" onClick={resetStats} disabled={resetting || (history !== null && Object.keys(history.categories).length === 0)}>
          {resetting ? 'Resetting stats...' : 'Reset stats'}
        </button>
        {resetMessage && <p role="status">{resetMessage}</p>}
      </footer>
    </section>
    {detail && detailNumber !== undefined ? <RunDetail key={detail.id} run={detail} number={detailNumber + 1} back={back} />
      : detailId !== null && <section className="stats-page">
        <h2>More Stats</h2>
        <p role="status">{warning || 'This run is no longer available for this player.'}</p>
        <button type="button" onClick={back}>Back to Stats</button>
      </section>}
  </>);
}
