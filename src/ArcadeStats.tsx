import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createBarModel, type BarModel } from 'graphiti/bars';
import { mountBars, type BarsBrowser } from 'graphiti/bars-browser';
import 'graphiti/bars.css';
import { averageTime, describeCategory, gameCatalog, gameIds, loadArcadeHistory, resetArcadeHistory, usualTime, type ArcadeRun } from './arcade-stats.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const runTime = (ms: number) => `${timeNumber.format(ms / 1000)} s`;
const roundsLabel = (count: number) => `${count} ${count === 1 ? 'round' : 'rounds'}`;
const recentRunsHeading = 'Recent runs';

function chartRecords(runs: readonly ArcadeRun[]) {
  return runs.map(({ id, date, times }, index) => {
    const value = averageTime(times);
    return { id, label: `#${runs.length - index} · ${dateLabel.format(date)}`, value, display: runTime(value), metadata: roundsLabel(times.length) };
  });
}
type ChartRecord = ReturnType<typeof chartRecords>[number];

function RunChart({ model, selectedId, onSelect }: {
  model: BarModel<ChartRecord>;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<BarsBrowser<ChartRecord>>(null);
  const count = model.rows.length;
  const scrollable = count > 4;
  useLayoutEffect(() => {
    if (!host.current) return;
    const mounted = mountBars(host.current, model, {
      caption: recentRunsHeading,
      categoryHeader: 'Run',
      valueHeader: 'Average per question',
      detailsHeader: 'Rounds',
      describeMetadata: (record) => record.metadata,
      axisLabel: runTime,
      onSelect: ({ id }) => onSelect(id),
      motion: { level: 'off' },
    });
    chart.current = mounted;
    return () => {
      mounted.destroy();
      chart.current = null;
    };
  }, [model, onSelect]);
  useLayoutEffect(() => { chart.current?.setSelected(selectedId); }, [model, onSelect, selectedId]);
  return (
    <div className="stats-chart">
      <h3 id="stats-chart-heading">{recentRunsHeading}</h3>
      {scrollable && <p id="stats-chart-hint" className="stats-note">{count} runs · Scroll to see more</p>}
      <div
        className="stats-chart-viewport"
        ref={host}
        role={scrollable ? 'region' : undefined}
        aria-labelledby={scrollable ? 'stats-chart-heading' : undefined}
        aria-describedby={scrollable ? 'stats-chart-hint' : undefined}
        tabIndex={scrollable ? 0 : undefined}
      />
    </div>
  );
}

function RecentRuns({ runs }: { runs: ArcadeRun[] }) {
  const [selectedId, setSelectedId] = useState(runs[0].id);
  const selected = runs.find(({ id }) => id === selectedId) ?? runs[0];
  const model = useMemo(() => {
    if (runs.length < 2) return;
    const records = chartRecords(runs);
    return createBarModel({ records, domain: [0, Math.max(...records.map(({ value }) => value))] });
  }, [runs]);

  return (
    <div className="stats-history">
      {model?.ok ? (
        <RunChart model={model.value} selectedId={selected.id} onSelect={setSelectedId} />
      ) : runs.length === 1 ? (
        <p className="stats-note">Finish one more run with these settings to see the chart.</p>
      ) : (
        <section aria-label="Recent runs">
          <p role="status">The chart is unavailable. You can still select a run below.</p>
          <ul className="stats-run-list">
            {chartRecords(runs).map(({ id, label, display }) => (
              <li key={id}><button type="button" aria-current={id === selected.id} onClick={() => setSelectedId(id)}>{label}: {display}</button></li>
            ))}
          </ul>
        </section>
      )}
      <section className="stats-run" aria-labelledby="stats-run-heading">
        <div aria-live="polite" aria-atomic="true">
          <div className="stats-run-header">
            <h3 id="stats-run-heading">Selected run</h3>
            <p className="stats-run-date">
              <span>#{runs.length - runs.indexOf(selected)} · </span>
              <time dateTime={new Date(selected.date).toISOString()}>{dateLabel.format(selected.date)}</time>
            </p>
          </div>
          <dl className="stats-run-times">
            <div><dt>Rounds</dt><dd>{selected.times.length}</dd></div>
            <div><dt>Avg. per question</dt><dd>{runTime(averageTime(selected.times))}</dd></div>
            <div><dt>Fastest question</dt><dd>{runTime(Math.min(...selected.times))}</dd></div>
            <div><dt>Total answer time</dt><dd>{runTime(selected.times.reduce((sum, time) => sum + time, 0))}</dd></div>
          </dl>
        </div>
      </section>
    </div>
  );
}

export function ArcadeStats() {
  const [{ history, warning }, setHistory] = useState(() => loadArcadeHistory());
  const [gameChoice, setGameChoice] = useState('');
  const [categoryChoice, setCategoryChoice] = useState('');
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
      setGameChoice('');
      setCategoryChoice('');
    }
    setResetMessage(result.warning || 'Arcade stats reset.');
    setResetting(false);
  }
  const categories = Object.entries(history?.categories ?? {}).flatMap(([key, stats]) => {
    const description = describeCategory(key);
    return description ? [{ key, stats, ...description }] : [];
  });
  const latest = history?.recent[0]?.category;
  const latestGame = categories.find(({ key }) => key === latest)?.game;
  const game = gameIds.find((id) => id === gameChoice) ?? latestGame ?? categories[0]?.game ?? gameIds[0];
  const groups = categories.filter((category) => category.game === game);
  const latestForGame = history?.recent.find(({ category }) => groups.some(({ key }) => key === category))?.category;
  const group = groups.find(({ key }) => key === categoryChoice)
    ?? groups.find(({ key }) => key === latestForGame) ?? groups[0];
  const recent = useMemo(
    () => history?.recent.filter(({ category }) => category === group?.key) ?? [],
    [history, group?.key],
  );

  return (
    <section className="stats-page" aria-labelledby="stats-heading">
      <header className="stats-header">
        <h2 id="stats-heading">Arcade Stats</h2>
        {player ? <PlayerTag player={player} className="stats-player" /> : <p className="stats-player stats-note">This browser</p>}
        <a className="stats-link" href="./">Back to lobby</a>
      </header>
      {warning ? <p role="status">{warning}</p> : (
        <>
          <div className="stats-filters">
            <label>Game
              <select value={game} onChange={(event) => { setGameChoice(event.target.value); setCategoryChoice(''); }}>
                {gameIds.map((id) => <option key={id} value={id}>{gameCatalog[id].name}</option>)}
              </select>
            </label>
            {group && (
              <label>Settings
                <select value={group.key} onChange={(event) => setCategoryChoice(event.target.value)}>
                  {groups.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            )}
          </div>
          <section className="card stats-game" data-game={game} aria-label={gameCatalog[game].name}>
            {group ? (
              <>
                <dl className="stats-times" aria-label="Stats for selected settings">
                  <div><dt>Fastest average</dt><dd>{runTime(group.stats.bestAverage)}</dd></div>
                  <div><dt>Typical average</dt><dd>{runTime(usualTime(group.stats.recentAverages))}</dd></div>
                  <div><dt>Fastest question</dt><dd>{runTime(group.stats.fastestQuestion)}</dd></div>
                  <div><dt>Runs</dt><dd>{group.stats.count}</dd></div>
                </dl>
                {recent.length > 0 ? <RecentRuns key={group.key} runs={recent} /> : (
                  <p className="stats-note">No recent runs here. Finish a run with these settings to see its details.</p>
                )}
                <details className="stats-info">
                  <summary>About these stats</summary>
                  <p>Run averages are per question. Typical is the median of up to 10 recent run averages.</p>
                  {groups.length > 1 && <p>Runs across all settings: {groups.reduce((total, { stats }) => total + stats.count, 0)}</p>}
                </details>
              </>
            ) : (
              <p className="stats-note">No runs yet. <a className="stats-link" href="./?game=arcade">Play Arcade</a></p>
            )}
          </section>
        </>
      )}
      <footer className="stats-footer">
        <button type="button" onClick={resetStats} disabled={resetting || (history !== null && categories.length === 0)}>
          {resetting ? 'Resetting stats...' : 'Reset stats'}
        </button>
        {resetMessage && <p role="status">{resetMessage}</p>}
      </footer>
    </section>
  );
}
