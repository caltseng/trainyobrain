import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createBarModel } from 'graphiti/bars';
import { createPieModel, type PieRecord } from 'graphiti/pie';
import { mountPie } from 'graphiti/pie-browser';
import 'graphiti/pie.css';
import {
  averageTime, countFirstTries, dayParam, describeCategory, gameCatalog, gameIds, loadArcadeHistory, localDay, missingSavedRuns,
  neighborDays, parseDayParam, recentRunLimit, recordedDays, resetArcadeHistory, savedRuns, summarizeArcadeRuns, usualTime,
  type ArcadeRun, type GameId,
} from './arcade-stats.ts';
import { guestStatsId, playerStorage, statsPlayer, statsPlayers } from './players.ts';
import { suggestPractice } from './practice-suggestion.ts';
import { MyProgress } from './MyProgress.tsx';
import { FirstTryChart, ProgressMetrics } from './StatsProgress.tsx';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dayLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });
// Formats a `localDay` number, which counts calendar days from the UTC epoch.
const calendarLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
const clockLabel = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const timeNumber = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const runTime = (ms: number) => `${timeNumber.format(ms / 1000)} s`;
function totalTime(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}
const scoreLabel = (correct: number, recorded: number) => `${correct}/${recorded}`;
const accuracyLabel = (correct: number, recorded: number) => percent.format(correct / recorded);
const roundsLabel = (count: number) => `${count} ${count === 1 ? 'round' : 'rounds'}`;
const runsLabel = (count: number) => `${count} ${count === 1 ? 'run' : 'runs'}`;
type Categories = NonNullable<ReturnType<typeof loadArcadeHistory>['history']>['categories'];
type GameFilter = GameId | 'all';
type RunRow = { run: ArcadeRun; number: number; gameName: string; settings: string; played: string };

function PlayMix({ counts, game, chooseGame }: {
  counts: ReturnType<typeof summarizeArcadeRuns>['byGame']; game: GameFilter; chooseGame: (id: GameId) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [colors, setColors] = useState<string[] | null>(null);
  const games = useMemo(() => gameIds.flatMap((id) => {
    const count = counts.get(id)?.runs;
    return count ? [{ id, count }] : [];
  }), [counts]);

  useLayoutEffect(() => {
    if (!host.current || games.length === 0) return;
    const total = games.reduce((sum, { count }) => sum + count, 0);
    const root: PieRecord = {
      id: 'games', parentId: null, label: 'Games played',
      value: { kind: 'numeric', value: total, display: runsLabel(total) },
      breakdown: { completeness: 'complete', normalization: 'known-sum', denominator: null },
    };
    const model = createPieModel({ id: 'arcade-play-mix', records: [root, ...games.map(({ id, count }): PieRecord => ({
      id, parentId: root.id, label: gameCatalog[id].name, value: { kind: 'numeric', value: count, display: runsLabel(count) },
    }))] });
    const chart = model.ok ? mountPie(host.current, model.value, {
      radii: { outer: 1, inner: 0 }, motion: { level: 'off' },
    }) : null;
    if (!chart?.ok) {
      setColors(null);
      return;
    }
    // The external legend mirrors Graphiti's rendered colors without maintaining a second palette.
    setColors(Array.from(host.current.querySelectorAll('.gp-slice'), (slice) => slice.getAttribute('fill') ?? ''));
    return () => chart.value.destroy();
  }, [games]);

  return <section className="stats-mix" aria-labelledby="stats-mix-heading">
    <h4 id="stats-mix-heading">Games played</h4>
    <p className="stats-note">Share of saved Arcade runs</p>
    {games.length ? <>
      <div className="stats-mix-content" data-chart={colors?.length === games.length ? 'ready' : 'unavailable'}>
        <div className="stats-pie" ref={host} aria-hidden="true" inert />
        <ul className="stats-legend" role="list" aria-label="Games and saved run counts">
          {games.map(({ id, count }, index) => <li key={id}>
            <button type="button" aria-pressed={game === id} onClick={() => chooseGame(id)}>
              {colors?.[index] && <span aria-hidden="true" style={{ backgroundColor: colors[index] }} />}
              {gameCatalog[id].name}: {runsLabel(count)}
            </button>
          </li>)}
        </ul>
      </div>
      {colors?.length !== games.length && <p className="stats-note" role="status">Play mix chart unavailable.</p>}
    </> : <p className="stats-note">No saved Arcade runs yet.</p>}
  </section>;
}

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

function RecentRuns({ rows, categories, finishId, search, showGames, chooseRun, openRun, openDay }: {
  rows: RunRow[]; categories: Categories; finishId: string | null; search: string; showGames: boolean;
  chooseRun: (id: string) => void;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
  openDay: (date: number, opener: HTMLButtonElement) => void;
}) {
  const finishRow = useRef<HTMLLIElement>(null);
  const bars = useMemo(() => runBars(rows.map(({ run }) => run)), [rows]);
  const selectedRow = rows.find(({ run }) => run.id === finishId) ?? rows[rows.length - 1];
  const selected = selectedRow.run;
  const settings = categories[selected.category];
  const earlier = summarizeArcadeRuns(rows.map(({ run }) => run)
    .filter((run) => run.category === selected.category && run.date < selected.date));
  const query = search.trim().toLocaleLowerCase();
  const visible = query ? rows.filter(({ gameName, settings, played, number }) =>
    [gameName, settings, played, `run #${number}`, String(number)].some((value) => value.toLocaleLowerCase().includes(query)),
  ) : rows;
  const scrollable = visible.length > 4;

  useLayoutEffect(() => { finishRow.current?.scrollIntoView({ block: 'nearest' }); }, []);

  return (
    <div className="stats-history">
      <section className="stats-run-comparison" aria-labelledby="stats-comparison-heading">
        <h3 id="stats-comparison-heading">Run #{selectedRow.number} at a glance</h3>
        <p className="stats-note">{showGames && `${selectedRow.gameName} · `}{selectedRow.settings}</p>
        <dl className="stats-times">
          <div><dt>First-try score</dt><dd>{selected.firstTries
            ? scoreLabel(countFirstTries(selected.firstTries), selected.firstTries.length) : 'Not recorded'}</dd></div>
          <div><dt>Time per question</dt><dd>{runTime(averageTime(selected.times))}</dd></div>
          {earlier.recorded > 0 && <div><dt>Earlier first-try accuracy</dt><dd>{accuracyLabel(earlier.firstTry, earlier.recorded)}</dd></div>}
          {earlier.average !== null && <div><dt>Earlier time per question</dt><dd>{runTime(earlier.average)}</dd></div>}
        </dl>
        <p className="stats-note">Earlier runs use the same settings. Missing first-try scores are not counted as incorrect. One run alone does not establish a trend.</p>
      </section>
      <section className="stats-chart" aria-labelledby="stats-chart-heading">
        <h3 id="stats-chart-heading">Recent runs</h3>
        <p id="stats-chart-hint" className="stats-note">
          {runsLabel(visible.length)}{scrollable && ' · Scroll to see more'}. Bar lengths compare runs with the same settings only.
        </p>
        {visible.length === 0 ? <p className="stats-note" role="status">No runs match your search.</p> :
        <div className="stats-chart-viewport" role={scrollable ? 'region' : undefined}
          aria-label={scrollable ? 'Scrollable run history' : undefined}
          aria-describedby={scrollable ? 'stats-chart-hint' : undefined} tabIndex={scrollable ? 0 : undefined}>
          <ol className="stats-run-list" aria-label="Recent runs" role="list">
            {visible.map(({ run, number, gameName, settings, played }) => {
              const { id, date, times, firstTries } = run;
              const description = showGames ? `${gameName}, ${settings}` : settings;
              const bar = bars.get(id);
              const display = bar?.display ?? runTime(averageTime(times));
              return (
                <li key={id} ref={id === finishId ? finishRow : undefined}>
                  <div className="stats-run-date">
                    <strong>#{number}</strong> · <button type="button" className="stats-date"
                      aria-label={`Games played on ${dayLabel.format(date)}`} onClick={(event) => openDay(date, event.currentTarget)}>
                      <time dateTime={new Date(date).toISOString()}>{played}</time>
                    </button>
                    <div>{showGames && <strong className="stats-run-game">{gameName} · </strong>}<span className="stats-run-settings">{settings}</span> · <span className="stats-run-rounds">{roundsLabel(times.length)}</span></div>
                    {firstTries && <div className="stats-score">First try: {scoreLabel(countFirstTries(firstTries), firstTries.length)}</div>}
                  </div>
                  <button type="button" className="stats-bar" aria-current={id === selected.id || undefined}
                    aria-label={`Select run #${number}, ${description}, ${display} per question`} onClick={() => chooseRun(id)}>
                    <span className="stats-bar-track" aria-hidden="true">
                      {bar?.fraction != null && <span className="stats-bar-fill" style={{ width: `${bar.fraction * 100}%` }} />}
                    </span>
                    <span className="stats-bar-time" aria-hidden="true">{display}</span>
                  </button>
                  <button type="button" className="stats-more" aria-label={`More Stats for run #${number}${showGames ? `, ${gameName}` : ''}`}
                    onClick={(event) => {
                      chooseRun(id);
                      openRun(run, event.currentTarget);
                    }}>More Stats</button>
                </li>
              );
            })}
          </ol>
        </div>}
      </section>
      <section aria-labelledby="stats-settings-heading">
        <h3 id="stats-settings-heading">Same-settings stats</h3>
        <div aria-live="polite" aria-atomic="true">
          <p className="stats-note">Run #{selectedRow.number} · {showGames && `${selectedRow.gameName} · `}{selectedRow.settings}</p>
          <SettingsTimes stats={settings} />
        </div>
        <details className="stats-info">
          <summary>About these stats</summary>
          <p>Run averages are per question. Typical is the median of up to 10 recent run averages with the same settings.</p>
        </details>
      </section>
      <FirstTryChart runs={rows.map(({ run }) => run)} selected={selected} chooseRun={chooseRun} openDay={openDay} />
    </div>
  );
}

function DayStats({ day, allRuns, days, numbers, playerName, grownups, incomplete, goToDay, close, openRun }: {
  day: number; allRuns: ArcadeRun[]; days: number[]; numbers: Map<string, number>; playerName: string; grownups: boolean;
  incomplete: boolean; goToDay: (day: number) => void; close: () => void;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
}) {
  const label = calendarLabel.format(day * 86_400_000);
  const runs = allRuns.filter((run) => localDay(run.date) === day).reverse();
  const totals = summarizeArcadeRuns(runs);
  const { previous, next } = neighborDays(days, day);
  // Typing changes a date input's value after nearly every keystroke, so the picked date only opens on Enter or Show day.
  const [draft, setDraft] = useState({ day, value: dayParam(day) });
  const picked = draft.day === day ? draft.value : dayParam(day);
  function showPicked() {
    const target = parseDayParam(picked);
    if (target !== null && target !== day) goToDay(target);
  }

  function summary(games: ArcadeRun[]) {
    const stats = summarizeArcadeRuns(games);
    return <dl className="stats-times">
      <div><dt>Games finished</dt><dd>{games.length}</dd></div>
      <div><dt>Questions</dt><dd>{stats.rounds}</dd></div>
      <div><dt>Right on the first try</dt><dd>{stats.recorded
        ? scoreLabel(stats.firstTry, stats.recorded) : 'Not recorded'}</dd></div>
      {grownups && <>
        <div><dt>Time in questions</dt><dd>{totalTime(stats.milliseconds)}</dd></div>
        {stats.average !== null && <div><dt>Time per question</dt><dd>{runTime(stats.average)}</dd></div>}
        {stats.recorded > 0 && <div><dt>First-try accuracy</dt><dd>{accuracyLabel(stats.firstTry, stats.recorded)}</dd></div>}
      </>}
    </dl>;
  }

  return <section className="card stats-overview stats-day" aria-labelledby="stats-day-heading">
    <header className="progress-caption">
      <h3 id="stats-day-heading" tabIndex={-1}>Games on {label}</h3>
      <button type="button" onClick={close}>Close day</button>
    </header>
    <nav className="stats-day-nav" aria-label="Days with games">
      <button type="button" disabled={previous === undefined} onClick={() => previous !== undefined && goToDay(previous)}
        aria-label={previous === undefined ? 'No earlier day with games'
          : `Earlier day with games: ${calendarLabel.format(previous * 86_400_000)}`}>
        <span aria-hidden="true">←</span> Earlier day
      </button>
      <label>Pick a date
        <input type="date" value={picked} required onChange={(event) => setDraft({ day, value: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            showPicked();
          }} />
      </label>
      <button type="button" className="stats-day-show" onClick={showPicked}>Show day</button>
      <button type="button" disabled={next === undefined} onClick={() => next !== undefined && goToDay(next)}
        aria-label={next === undefined ? 'No later day with games'
          : `Later day with games: ${calendarLabel.format(next * 86_400_000)}`}>
        Later day <span aria-hidden="true">→</span>
      </button>
    </nav>
    {runs.length === 0 ? <p className="stats-day-empty" role="status">No saved games for {playerName} on {label}.</p> : <>
      <p className="stats-note">{playerName} · {totals.byGame.size} {totals.byGame.size === 1 ? 'game type' : 'game types'}</p>
      {summary(runs)}
      {totals.recorded < totals.rounds && <p className="stats-note">
        First-try scores were saved for {totals.recorded} of {totals.rounds} questions.
      </p>}
      {gameIds.map((id) => {
        const dailyRuns = runs.filter((run) => describeCategory(run.category)?.game === id);
        if (!dailyRuns.length) return null;
        return <section key={id} className="stats-day-game" data-game={id} aria-label={`${gameCatalog[id].name} on ${label}`}>
          <h4>{gameCatalog[id].name}</h4>
          {summary(dailyRuns)}
          <ol className="stats-day-runs">
            {dailyRuns.map((run) => <li key={run.id}>
              <div>
                <strong>#{numbers.get(run.id)} · <time dateTime={new Date(run.date).toISOString()}>{clockLabel.format(run.date)}</time></strong>
                <p className="stats-note">{describeCategory(run.category)?.label} · {run.times.length} {run.times.length === 1 ? 'question' : 'questions'}</p>
                <p className="stats-note">First try: {run.firstTries
                  ? scoreLabel(countFirstTries(run.firstTries), run.firstTries.length) : 'Not recorded'}</p>
              </div>
              <button type="button" aria-label={`Review ${gameCatalog[id].name} game #${numbers.get(run.id)}`}
                onClick={(event) => openRun(run, event.currentTarget)}>{grownups ? 'More Stats' : 'See answers'}</button>
            </li>)}
          </ol>
        </section>;
      })}
    </>}
    <p className="stats-note">Saved Arcade games for this player on this device.{incomplete
      && ' Some older games are no longer saved, so earlier days may be missing games.'}</p>
  </section>;
}

function RunDetail({ run, number, playerName, playerId, grownups, back }: {
  run: ArcadeRun; number: number; playerName: string; playerId: string; grownups: boolean; back: () => void;
}) {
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
        <h2 id="stats-run-heading" ref={heading} tabIndex={-1}>{grownups ? `More Stats: Run #${number}` : 'Your answers'}</h2>
        <p className="stats-note">{playerName} · {description && gameCatalog[description.game].name} · {description?.label} · {dateLabel.format(run.date)}</p>
      </header>
      <section className="card stats-overview stats-run-summary" aria-labelledby="stats-run-summary-heading">
        <h3 id="stats-run-summary-heading">Run summary</h3>
        <dl className="stats-times">
          {recorded > 0 && <>
            <div><dt>First-try score</dt><dd>{scoreLabel(correct, recorded)}</dd></div>
            <div><dt>First-try accuracy</dt><dd>{accuracyLabel(correct, recorded)}</dd></div>
          </>}
          {recorded === 0 && <div><dt>First-try score</dt><dd>Not recorded</dd></div>}
          {grownups && <>
            <div><dt>Avg. time per question</dt><dd>{runTime(averageTime(times))}</dd></div>
            <div><dt>Fastest question</dt><dd>{runTime(Math.min(...times))}</dd></div>
            <div><dt>Total time</dt><dd>{totalTime(times.reduce((sum, time) => sum + time, 0))}</dd></div>
          </>}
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
            <a className="stats-link" href={`./?practice=${run.id}&player=${playerId}`}>Use these settings</a>
          </section>
        </>}
      </section>
      <section className="card stats-overview" aria-labelledby="stats-questions-heading">
        <h3 id="stats-questions-heading">Questions</h3>
        <ol className="stats-round-times">
          {times.map((time, index) => {
            const firstTry = firstTries?.[index];
            const label = <><strong>Question {index + 1}</strong>{grownups && <span>{runTime(time)}</span>}
              {firstTry !== undefined && <span className={firstTry ? 'stats-score' : 'stats-retry'}>
                {firstTry ? 'First try' : 'Needed a retry'}
              </span>}</>;
            const answers = run.answers?.[index];
            return <li key={index}>{answers ? <details>
              <summary><span className="stats-question">{label}</span></summary>
              {answers.map(({ prompt, submitted, correct }, step) => <dl className="stats-answer" key={step}>
                <div><dt>Prompt</dt><dd>{prompt}</dd></div>
                <div><dt>First submitted answer</dt><dd>{submitted}</dd></div>
                {correct !== undefined && <div><dt>Correct answer</dt><dd>{correct}</dd></div>}
              </dl>)}
            </details> : <div className="stats-question">{label}</div>}</li>;
          })}
        </ol>
      </section>
    </section>
  );
}

export function ArcadeStats({ initialGame, initialRunId }: { initialGame?: GameId; initialRunId: string | null }) {
  const [roster] = useState(statsPlayers);
  function readLocation() {
    const params = new URLSearchParams(window.location.search);
    return { detailId: params.get('detail'), playerId: params.get('player'), grownups: params.get('audience') === 'grownups',
      day: parseDayParam(params.get('day')) };
  }
  const [{ detailId, playerId, grownups, day }, setLocation] = useState(readLocation);
  const requestedPlayer = statsPlayer(playerId, roster);
  const player = requestedPlayer === undefined && detailId === null ? roster.active : requestedPlayer;
  const selectedPlayerId = player?.id ?? guestStatsId;
  const playerIds = roster.players.map(({ id }) => id);
  if (roster.guest) playerIds.push(guestStatsId);
  const [reload, setReload] = useState(0);
  const loaded = useMemo(() => player === undefined
    ? { history: null, archived: [], archiveWarning: '', warning: 'This player is no longer available.' }
    : loadArcadeHistory(playerStorage(undefined, player)), [player, reload]);
  const { history, warning, archiveWarning } = loaded;
  const allRuns = useMemo(() => savedRuns(loaded), [loaded]);
  const days = useMemo(() => recordedDays(allRuns), [allRuns]);
  const numbers = useMemo(() => {
    const counts = new Map<GameId | undefined, number>();
    const result = new Map<string, number>();
    for (const run of allRuns.slice().reverse()) {
      const game = describeCategory(run.category)?.game;
      const number = (counts.get(game) ?? 0) + 1;
      counts.set(game, number);
      result.set(run.id, number);
    }
    return result;
  }, [allRuns]);
  const detail = allRuns.find(({ id }) => id === detailId);
  const entryRun = detail ?? allRuns.find(({ id }) => id === initialRunId);
  const [gameChoice, setGameChoice] = useState<GameFilter | undefined>(() =>
    new URLSearchParams(window.location.search).get('game') === 'all' ? 'all'
      : entryRun ? describeCategory(entryRun.category)?.game : initialGame);
  const [search, setSearch] = useState('');
  const [finishId, setFinishId] = useState(detail?.id ?? initialRunId);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const dayOpener = useRef<HTMLButtonElement>(null);
  const overview = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<{ opener: HTMLButtonElement; viewport: HTMLElement | null; listTop: number; pageTop: number }>(null);
  useLayoutEffect(() => {
    const onPopState = () => setLocation(readLocation());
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
    url.searchParams.set('player', selectedPlayerId);
    window.history.pushState({ fromStats: true }, '', url);
    setLocation({ detailId: run.id, playerId: selectedPlayerId, grownups, day });
  }

  function showDay(next: number | null) {
    const url = new URL(window.location.href);
    if (next === null) url.searchParams.delete('day');
    else url.searchParams.set('day', dayParam(next));
    url.searchParams.set('player', selectedPlayerId);
    window.history.pushState(null, '', url);
    setLocation({ detailId: null, playerId: selectedPlayerId, grownups, day: next });
  }

  function goToDay(next: number) {
    showDay(next);
    requestAnimationFrame(() => document.getElementById('stats-day-heading')?.focus());
  }

  function openDay(date: number, opener: HTMLButtonElement) {
    dayOpener.current = opener;
    goToDay(localDay(date));
  }

  function closeDay() {
    showDay(null);
    (dayOpener.current?.isConnected ? dayOpener.current : overview.current)?.focus();
  }

  function back() {
    if (window.history.state?.fromStats) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('detail');
    window.history.replaceState(window.history.state, '', url);
    setLocation({ detailId: null, playerId, grownups, day });
    requestAnimationFrame(() => (day !== null ? document.getElementById('stats-day-heading') : overview.current)?.focus());
  }
  async function resetStats() {
    if (player === undefined) return;
    const name = player?.name;
    const question = name
      ? `Reset ${name}'s arcade stats? This permanently deletes ${name}'s finished runs and arcade best times in this browser. Practice records, settings and other players' stats stay.`
      : 'Reset arcade stats? This permanently deletes finished runs and arcade best times in this browser. Practice records and settings will stay.';
    if (!window.confirm(question)) return;
    setResetting(true);
    setResetMessage('');
    const result = await resetArcadeHistory(playerStorage(undefined, player));
    if (!result.warning) {
      setReload((revision) => revision + 1);
      setGameChoice(undefined);
      setFinishId(null);
      if (day !== null) {
        const url = new URL(window.location.href);
        url.searchParams.delete('day');
        window.history.replaceState(window.history.state, '', url);
        setLocation({ detailId: null, playerId, grownups, day: null });
      }
    }
    setResetMessage(result.warning || 'Arcade stats reset.');
    setResetting(false);
  }
  function movePlayer(step: -1 | 1) {
    const index = playerIds.indexOf(selectedPlayerId);
    const id = playerIds[(index + step + playerIds.length) % playerIds.length];
    const url = new URL(window.location.href);
    url.searchParams.set('player', id);
    url.searchParams.delete('run');
    url.searchParams.delete('detail');
    window.history.replaceState(window.history.state, '', url);
    setLocation({ detailId: null, playerId: id, grownups, day });
    setFinishId(null);
    setResetMessage('');
    returnTo.current = null;
  }
  function chooseGame(id: GameFilter) {
    if (id === game) return;
    setGameChoice(id);
    setFinishId(null);
  }
  const latestGame = describeCategory(history?.recent[0]?.category ?? '')?.game;
  const pastGame = describeCategory(Object.keys(history?.categories ?? {})[0] ?? '')?.game;
  const game = gameChoice ?? (grownups ? latestGame ?? pastGame : undefined) ?? 'all';
  const totals = useMemo(() => summarizeArcadeRuns(history?.recent ?? []), [history]);
  const rows = useMemo(() => (history?.recent.slice().reverse() ?? []).flatMap((run): RunRow[] => {
    const description = describeCategory(run.category);
    if (!description || (game !== 'all' && description.game !== game)) return [];
    return [{ run, number: numbers.get(run.id) ?? 0, gameName: gameCatalog[description.game].name, settings: description.label,
      played: dateLabel.format(run.date) }];
  }), [history, game, numbers]);
  const scopedRuns = useMemo(() => rows.map(({ run }) => run), [rows]);
  const recentSettings = new Set(rows.map(({ run }) => run.category));
  const pastSettings = Object.entries(history?.categories ?? {}).flatMap(([category, stats]) => {
    const description = describeCategory(category);
    if (!description || (game !== 'all' && description.game !== game) || recentSettings.has(category)) return [];
    const label = game === 'all' ? `${gameCatalog[description.game].name} · ${description.label}` : description.label;
    return [{ category, stats, label }];
  });
  const gameName = game === 'all' ? 'All games' : gameCatalog[game].name;

  const detailNumber = detail && numbers.get(detail.id);
  const audienceParams = new URLSearchParams({ view: 'stats', player: selectedPlayerId });
  audienceParams.set('game', game === 'all' ? game : gameCatalog[game].slug);
  if (!grownups) audienceParams.set('audience', 'grownups');
  if (finishId) audienceParams.set('run', finishId);
  if (day !== null) audienceParams.set('day', dayParam(day));

  return (<>
    <section className={`stats-page${grownups ? ' stats-grownups' : ' stats-kids'}`} aria-labelledby="stats-heading" hidden={detailId !== null}>
      <header className="stats-header">
        <h2 id="stats-heading" ref={overview} tabIndex={-1}>{grownups ? 'Grown-up stats' : 'My progress'}</h2>
        <a className="stats-link" href="./">Back to lobby</a>
        {grownups && <a className="stats-link" href="?view=settings">Parent settings</a>}
      </header>
      <div className="stats-filters stats-top-controls">
        <div className="stats-player" role="group" aria-labelledby="stats-player-label">
          <p id="stats-player-label" className="stats-player-label">{!roster.warning && playerIds.length > 1 ? 'Change player' : 'Player'}</p>
          {!roster.warning && playerIds.length > 1 && <button type="button" aria-label="Previous player"
            className="stats-player-prev" disabled={resetting} onClick={() => movePlayer(-1)}>←</button>}
          <h3 id="stats-player-name" aria-live="polite">{player?.name ?? 'Guest'}</h3>
          {!roster.warning && playerIds.length > 1 && <button type="button" aria-label="Next player"
            className="stats-player-next" disabled={resetting} onClick={() => movePlayer(1)}>→</button>}
          {!roster.warning && playerIds.length === 1 && <p className="stats-player-help stats-note">Only one player available. Add a player from the lobby.</p>}
        </div>
        {!grownups && <label>Game
          <select value={game} onChange={(event) => {
            const value = event.target.value;
            const id = value === 'all' ? value : gameIds.find((id) => id === value);
            if (id) chooseGame(id);
          }}>
            <option value="all">All games</option>
            {gameIds.map((id) => <option key={id} value={id}>{gameCatalog[id].name}</option>)}
          </select>
        </label>}
        {history && day === null && <button type="button" className="stats-days-button" onClick={(event) => {
          dayOpener.current = event.currentTarget;
          goToDay(days.at(-1) ?? localDay(Date.now()));
        }}>Games by day</button>}
      </div>
      {history && day !== null && <DayStats day={day} allRuns={allRuns} days={days} numbers={numbers}
        playerName={player?.name ?? 'Guest'} grownups={grownups} incomplete={missingSavedRuns(history.categories, allRuns)}
        goToDay={goToDay} close={closeDay} openRun={openRun} />}
      {archiveWarning && <p role="status">{archiveWarning}</p>}
      {roster.warning && <p role="status">{roster.warning}</p>}
      {!history ? <p role="status">{warning}</p> : (
        grownups ? <div className="stats-layout">
          <div className="stats-game-column">
            <div className="stats-filters">
              <label>Pick a game to see its runs
                <select value={game} onChange={(event) => {
                  const value = event.target.value;
                  const id = value === 'all' ? value : gameIds.find((id) => id === value);
                  if (id) chooseGame(id);
                }}>
                  <option value="all">All games</option>
                  {gameIds.map((id) => {
                    const counts = totals.byGame.get(id);
                    return <option key={id} value={id}>{gameCatalog[id].name} — {counts
                      ? `${runsLabel(counts.runs)} · ${roundsLabel(counts.rounds)}` : 'No runs yet'}</option>;
                  })}
                </select>
              </label>
              <label>Search runs
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
              </label>
            </div>
            <ProgressMetrics runs={scopedRuns} allGames={game === 'all'}
              selected={scopedRuns.find(({ id }) => id === finishId) ?? scopedRuns.at(-1)} />
            <section className="card stats-game" data-game={game === 'all' ? undefined : game} aria-label={gameName}>
              {rows.length ? (
                <RecentRuns key={`${selectedPlayerId}:${game}`} rows={rows} categories={history.categories}
                  finishId={finishId} search={search} showGames={game === 'all'} chooseRun={setFinishId} openRun={openRun} openDay={openDay} />
              ) : (
                <p className="stats-note">{pastSettings.length ? 'No retained runs' : 'No runs yet'}{game !== 'all' && ` for ${gameName}`}. <a className="stats-link" href="./?game=arcade">Play Arcade</a></p>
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
          <section className="card stats-overview" aria-labelledby="stats-overview-heading">
            <h3 id="stats-overview-heading">All games overview</h3>
            <dl className="stats-times">
              <div><dt>Games played</dt><dd>{totals.byGame.size} of {gameIds.length}</dd></div>
              <div><dt>Saved runs</dt><dd>{history.recent.length}</dd></div>
              <div><dt>Saved rounds</dt><dd>{totals.rounds}</dd></div>
              <div><dt>Time in rounds</dt><dd>{totalTime(totals.milliseconds)}</dd></div>
              {totals.average !== null && <>
                <div><dt>Avg. run time</dt><dd>{runTime(totals.milliseconds / history.recent.length)}</dd></div>
                <div><dt>Avg. time per question</dt><dd>{runTime(totals.average)}</dd></div>
              </>}
              {totals.recorded > 0 && <>
                <div><dt>Total first-try score</dt><dd>{scoreLabel(totals.firstTry, totals.recorded)}</dd></div>
                <div><dt>First-try accuracy</dt><dd>{accuracyLabel(totals.firstTry, totals.recorded)}</dd></div>
              </>}
            </dl>
            <p className="stats-note">Up to {recentRunLimit} runs per storage key. Time totals and averages describe saved activity, not performance comparisons.</p>
            {totals.scoredRuns < history.recent.length && <p className="stats-note">
              First-try coverage: {totals.recorded} of {totals.rounds} questions across {totals.scoredRuns} of {history.recent.length} runs.
            </p>}
            <PlayMix counts={totals.byGame} game={game} chooseGame={chooseGame} />
          </section>
        </div> : <MyProgress key={`${selectedPlayerId}:${game}:${reload}`} runs={scopedRuns} allGames={game === 'all'} numbers={numbers}
          initialRunId={finishId} playerId={selectedPlayerId} chooseRun={setFinishId} openRun={openRun} openDay={openDay} />
      )}
      <a className="stats-audience-link" href={`./?${audienceParams}`}>
        <strong>{grownups ? 'My progress' : 'Grown-up stats'}</strong>
        <span>{grownups ? 'Back to the kid-friendly page' : 'Times, settings and comparisons'} <span aria-hidden="true">→</span></span>
      </a>
      {grownups &&
      <footer className="stats-footer">
        <button type="button" onClick={resetStats} disabled={resetting || !history || Object.keys(history.categories).length === 0}>
          {resetting ? 'Resetting stats...' : 'Reset stats'}
        </button>
        {resetMessage && <p role="status">{resetMessage}</p>}
      </footer>}
    </section>
    {detail && detailNumber !== undefined ? <RunDetail key={`${selectedPlayerId}:${detail.id}`} run={detail} number={detailNumber}
      playerName={player?.name ?? 'Guest'} playerId={selectedPlayerId} grownups={grownups} back={back} />
      : detailId !== null && <section className="stats-page">
        <h2>More Stats</h2>
        <p role="status">{warning || 'This run is no longer available for this player.'}</p>
        <button type="button" onClick={back}>Back to Stats</button>
      </section>}
  </>);
}
