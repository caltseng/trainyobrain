import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createBarModel } from 'graphiti/bars';
import {
  averageTime, describeCategory, gameCatalog, gameIds, loadArcadeHistory, resetArcadeHistory,
  summarizeArcadeRuns, usualTime, type ArcadeRun, type GameId,
} from './arcade-stats.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const runTime = (ms: number) => `${timeNumber.format(ms / 1000)} s`;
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

function RecentRuns({ runs, categories, finishRun }: { runs: ArcadeRun[]; categories: Categories; finishRun?: ArcadeRun }) {
  const [selectedId, setSelectedId] = useState(finishRun?.id ?? runs.at(-1)?.id);
  const [details, setDetails] = useState<{ run: ArcadeRun; number: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const finishRow = useRef<HTMLLIElement>(null);
  const bars = useMemo(() => runBars(runs), [runs]);
  const selected = runs.find(({ id }) => id === selectedId) ?? runs[runs.length - 1];
  const settings = categories[selected.category];
  const scrollable = runs.length > 4;

  useLayoutEffect(() => { finishRow.current?.scrollIntoView({ block: 'nearest' }); }, []);
  useLayoutEffect(() => {
    if (details) dialog.current?.showModal();
  }, [details]);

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
              const { id, date, category, times } = run;
              const description = describeCategory(category)?.label;
              const bar = bars.get(id);
              const display = bar?.display ?? runTime(averageTime(times));
              const number = index + 1;
              return (
                <li key={id} ref={id === finishRun?.id ? finishRow : undefined}>
                  <div className="stats-run-date">
                    <strong>#{number}</strong> · <time dateTime={new Date(date).toISOString()}>{dateLabel.format(date)}</time>
                    <div><span className="stats-run-settings">{description}</span> · <span className="stats-run-rounds">{roundsLabel(times.length)}</span></div>
                  </div>
                  <button type="button" className="stats-bar" aria-current={id === selected.id || undefined}
                    aria-label={`Select run #${number}, ${description}, ${display} per question`} onClick={() => setSelectedId(id)}>
                    <span className="stats-bar-track" aria-hidden="true">
                      {bar?.fraction != null && <span className="stats-bar-fill" style={{ width: `${bar.fraction * 100}%` }} />}
                    </span>
                    <span className="stats-bar-time" aria-hidden="true">{display}</span>
                  </button>
                  <button type="button" className="stats-more" aria-label={`More Stats for run #${number}`} aria-haspopup="dialog"
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setSelectedId(id);
                      setDetails({ run, number });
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
      <dialog className="stats-run" ref={dialog} aria-labelledby="stats-run-heading"
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        onClose={() => { setDetails(null); opener.current?.focus(); }}>
        {details && (
          <div className="stats-run-content">
            <div className="stats-run-header">
              <h3 id="stats-run-heading">Run #{details.number} details</h3>
              <button type="button" onClick={() => dialog.current?.close()} autoFocus>Close</button>
            </div>
            <p className="stats-run-date">{describeCategory(details.run.category)?.label}</p>
            <dl className="stats-run-times">
              <div><dt>Avg. time per question</dt><dd>{runTime(averageTime(details.run.times))}</dd></div>
              <div><dt>Fastest round</dt><dd>{runTime(Math.min(...details.run.times))}</dd></div>
              <div><dt>Total time</dt><dd>{runTime(details.run.times.reduce((sum, time) => sum + time, 0))}</dd></div>
              <div><dt>Rounds</dt><dd>{details.run.times.length}</dd></div>
            </dl>
            <h4>Round times</h4>
            <ol className="stats-round-times">
              {details.run.times.map((time, index) => <li key={index}>{runTime(time)}</li>)}
            </ol>
          </div>
        )}
      </dialog>
    </div>
  );
}

export function ArcadeStats({ initialGame, initialRunId }: { initialGame?: GameId; initialRunId: string | null }) {
  const [{ history, warning }, setHistory] = useState(() => loadArcadeHistory());
  const [gameChoice, setGameChoice] = useState(initialGame);
  const [finishId, setFinishId] = useState(initialRunId);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const player = currentPlayer();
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

  return (
    <section className="stats-page" aria-labelledby="stats-heading">
      <header className="stats-header">
        <h2 id="stats-heading">Arcade Stats</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        <a className="stats-link" href="./">Back to lobby</a>
      </header>
      {!history ? <p role="status">{warning}</p> : (
        <>
          <section className="card stats-overview" aria-labelledby="stats-overview-heading">
            <h3 id="stats-overview-heading">All games overview</h3>
            <dl className="stats-times">
              <div><dt>Games played</dt><dd>{totals.byGame.size} of {gameIds.length}</dd></div>
              <div><dt>Total runs</dt><dd>{history.recent.length}</dd></div>
              <div><dt>Total rounds</dt><dd>{totals.rounds}</dd></div>
              <div><dt>Time in rounds</dt><dd>{runTime(totals.milliseconds)}</dd></div>
              <div><dt>Avg. time per question</dt><dd>{totals.average === null ? '—' : runTime(totals.average)}</dd></div>
            </dl>
            <p className="stats-note">Based on runs saved in Recent runs.</p>
          </section>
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
                finishRun={recent.find(({ id }) => id === finishId)} />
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
        </>
      )}
      <footer className="stats-footer">
        <button type="button" onClick={resetStats} disabled={resetting || (history !== null && Object.keys(history.categories).length === 0)}>
          {resetting ? 'Resetting stats...' : 'Reset stats'}
        </button>
        {resetMessage && <p role="status">{resetMessage}</p>}
      </footer>
    </section>
  );
}
