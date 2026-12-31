import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createBarModel } from 'graphiti/bars';
import {
  averageTime, countFirstTries, dayParam, describeCategory, gameCatalog, gameIds, loadArcadeHistory, localDay,
  neighborDays, parseDayParam, recordedDays, recordedDayStreak, resetArcadeHistory, savedRuns, summarizeArcadeRuns, updateArcadeStars, usualTime,
  type ArcadeRun, type GameId,
} from './arcade-stats.ts';
import { guestStatsId, playerStorage, statsOwnershipWarning, statsPlayer, statsPlayers, statsWriteStorage } from './players.ts';
import { suggestPractice } from './practice-suggestion.ts';
import { MyProgress } from './MyProgress.tsx';
import { FirstTryChart } from './StatsProgress.tsx';
import { ParentSettings } from './SettingsPage.tsx';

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
const runsLabel = (count: number) => `${count} ${count === 1 ? 'run' : 'runs'}`;
type Categories = NonNullable<ReturnType<typeof loadArcadeHistory>['history']>['categories'];
type GameFilter = GameId | 'all';
type StatsTab = 'Overview' | 'Progress' | 'History';
const statsTabs = { Overview: '\u2302', Progress: '\u25a5', History: '\u25f7' } satisfies Record<StatsTab, string>;
const gameIcons: Record<GameId, string> = {
  grid: '\u25a6', frame: '\u25a4', bonds: '\u25c8', quicksum: '+',
  wordmix: 'ABC', missing: '?', firstletter: 'A', multiply: '\u00d7', fraction: '\u00bd', picturepick: '\u25c9',
};
const pieColors = ['#69eaff', '#ffbd71', '#cab1ff', '#b9f271', '#fca5da', '#77beff', '#ff8d83', '#70dfb2', '#eed872', '#e69fff'];

function gameFromSlug(slug: string | null): GameFilter | undefined {
  return slug === 'all' ? 'all' : gameIds.find((id) => gameCatalog[id].slug === slug);
}

function piePoint(turn: number) {
  const angle = (turn - .25) * 2 * Math.PI;
  return `${100 + 95 * Math.cos(angle)} ${100 + 95 * Math.sin(angle)}`;
}

function PlayMix({ counts, game, chooseGame }: {
  counts: ReturnType<typeof summarizeArcadeRuns>['byGame']; game: GameFilter; chooseGame: (id: GameId) => void;
}) {
  const [hover, setHover] = useState<GameId>();
  const [focus, setFocus] = useState<GameId>();
  const games = gameIds.flatMap((id, index) => {
    const count = counts.get(id)?.runs;
    return count ? [{ id, count, color: pieColors[index] }] : [];
  });
  const total = games.reduce((sum, { count }) => sum + count, 0);
  let offset = 0;
  const slices = games.map(({ id, count, color }) => {
    const start = offset / total;
    offset += count;
    const end = offset / total;
    const share = percent.format(count / total);
    return { id, count, color, share, label: `${gameCatalog[id].name}: ${runsLabel(count)} (${share})`,
      path: count === total ? 'M 100 5 A 95 95 0 1 1 100 195 A 95 95 0 1 1 100 5 Z'
        : `M 100 100 L ${piePoint(start)} A 95 95 0 ${count / total > .5 ? 1 : 0} 1 ${piePoint(end)} Z` };
  });
  const active = slices.find(({ id }) => id === (hover ?? focus)) ?? slices.find(({ id }) => id === game);

  return <section className="stats-mix" aria-labelledby="stats-mix-heading">
    <h4 id="stats-mix-heading">Share of all saved Arcade runs</h4>
    {games.length ? <>
      <div className="stats-mix-content">
        <div className="stats-pie">
          <svg viewBox="0 0 200 200" role="group" aria-label="Game mix pie">
            {slices.map(({ id, color, label, path }) => <path key={id} d={path} fill={color}
              role="button" tabIndex={0} aria-label={label} aria-pressed={game === id}
              onPointerEnter={() => setHover(id)} onPointerLeave={() => setHover(undefined)}
              onFocus={() => { setFocus(id); setHover(undefined); }} onBlur={() => setFocus(undefined)}
              onClick={() => chooseGame(id)} onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                chooseGame(id);
              }} />)}
          </svg>
          <p className="stats-pie-label" aria-hidden="true">{active?.label ?? runsLabel(total)}</p>
        </div>
        <ul className="stats-legend" role="list" aria-label="Game counts and percentages">
          {slices.map(({ id, count, share, color }) => <li key={id}>
            <button type="button" aria-pressed={game === id} onClick={() => chooseGame(id)}>
              <span aria-hidden="true" style={{ backgroundColor: color }} />
              {gameCatalog[id].name}: {runsLabel(count)} ({share})
            </button>
          </li>)}
        </ul>
      </div>
    </> : <p className="stats-note">No saved Arcade runs yet.</p>}
  </section>;
}

function OverviewSection({ parent, label, children }: { parent: boolean; label: string; children: ReactNode }) {
  return parent ? <details className="stats-section"><summary>{label}</summary>{children}</details>
    : <section className="stats-section"><h3>{label}</h3>{children}</section>;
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

function TimingProgress({ runs, selected, settings, chooseRun }: {
  runs: ArcadeRun[]; selected: ArcadeRun; settings: Categories[string]; chooseRun: (id: string) => void;
}) {
  const comparable = runs.filter(({ category }) => category === selected.category);
  const bars = runBars(comparable);
  return <section className="stats-section" aria-label="Same-settings timing">
    <h3>Same-settings timing</h3>
    <p className="stats-note">{describeCategory(selected.category)?.label}. Times are per question.</p>
    <SettingsTimes stats={settings} />
    <div className="stats-chart-viewport" role="region" aria-label="Scrollable run times" tabIndex={0}>
    <ol className="stats-timing-bars" aria-label="Run times, oldest first" role="list">
      {comparable.map(({ id, date }) => {
        const bar = bars.get(id);
        return <li key={id}><button type="button" className="stats-bar" aria-pressed={id === selected.id}
          aria-label={`${dateLabel.format(date)}, ${bar?.display} per question`} onClick={() => chooseRun(id)}>
          <span className="stats-bar-track" aria-hidden="true">
            {bar?.fraction != null && <span className="stats-bar-fill" style={{ width: `${bar.fraction * 100}%` }} />}
          </span>
          <span>{bar?.display}</span>
        </button></li>;
      })}
    </ol>
    </div>
  </section>;
}

function RunHistory({ runs, numbers, starred, busy, toggleStar, openRun, openDay }: {
  runs: ArcadeRun[]; numbers: ReadonlyMap<string, number>; starred: ReadonlySet<string>; busy: boolean;
  toggleStar: (run: ArcadeRun) => void;
  openRun: (run: ArcadeRun, opener: HTMLButtonElement) => void;
  openDay: (date: number, opener: HTMLButtonElement) => void;
}) {
  const [search, setSearch] = useState('');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const starredFilter = useRef<HTMLButtonElement>(null);
  const starOpener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (busy || !starOpener.current) return;
    if (!starOpener.current.isConnected && document.activeElement === document.body) starredFilter.current?.focus();
    starOpener.current = null;
  }, [busy, runs]);
  const query = search.trim().toLocaleLowerCase();
  const visible = runs.slice().reverse().flatMap((run) => {
    const description = describeCategory(run.category);
    if (!description || (onlyStarred && !starred.has(run.id))) return [];
    const gameName = gameCatalog[description.game].name;
    const played = dateLabel.format(run.date);
    const number = numbers.get(run.id);
    if (query && ![gameName, description.label, played, `run #${number}`].some((text) => text.toLocaleLowerCase().includes(query))) return [];
    return [{ run, description, gameName, played, number }];
  });
  return <section className="stats-section" aria-label="Run history">
    <div className="stats-filters">
      <div className="stats-switch" role="group" aria-label="History view">
        <button type="button" aria-pressed={!onlyStarred} onClick={() => setOnlyStarred(false)}>Recent</button>
        <button type="button" ref={starredFilter} aria-pressed={onlyStarred} onClick={() => setOnlyStarred(true)}>Starred</button>
      </div>
      <label>Search runs <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    </div>
    {visible.length ? <ol className="stats-history-cards" role="list" aria-label={onlyStarred ? 'Starred runs' : 'Recent runs'}>
      {visible.map(({ run, description, gameName, played, number }) => {
        const isStarred = starred.has(run.id);
        const runAction = 'View run';
        return <li key={run.id}>
          <header><span className="stats-game-icon" aria-hidden="true">{gameIcons[description.game]}</span>
            <strong>{gameName}</strong>
            <button type="button" className="stats-star" aria-label={`Star ${gameName} run #${number}`}
              aria-pressed={isStarred} aria-disabled={busy} onClick={(event) => {
                if (busy) return;
                starOpener.current = event.currentTarget;
                toggleStar(run);
              }}>{isStarred ? '\u2605' : '\u2606'}</button>
          </header>
          <p className="stats-note">{description.label}</p>
          <p className="stats-history-score">{run.firstTries ? scoreLabel(countFirstTries(run.firstTries), run.firstTries.length) : 'Not recorded'}
            <span className="stats-note"> first try</span></p>
          <button type="button" className="stats-date" aria-label={`Games played on ${dayLabel.format(run.date)}, ${played}`}
            onClick={(event) => openDay(run.date, event.currentTarget)}><time dateTime={new Date(run.date).toISOString()}>{played}</time></button>
          <button type="button" aria-label={`${runAction}, ${gameName} run #${number}`}
            onClick={(event) => openRun(run, event.currentTarget)}>{runAction}</button>
        </li>;
      })}
    </ol> : <p className="stats-note" role="status">{query ? 'No runs match your search.' : onlyStarred ? 'No starred runs yet.' : 'No saved runs yet.'}</p>}
  </section>;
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
        const runAction = grownups ? 'More Stats' : 'See answers';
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
              <button type="button" aria-label={`${runAction}, ${gameCatalog[id].name} game #${numbers.get(run.id)}`}
                onClick={(event) => openRun(run, event.currentTarget)}>{runAction}</button>
            </li>)}
          </ol>
        </section>;
      })}
    </>}
    <p className="stats-note">Saved Arcade games for this player on this device.{incomplete
      && ' Some older games are no longer saved, so earlier days may be missing games.'}</p>
  </section>;
}

function StatsDialog({ children, back }: { children: ReactNode; back: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>('#stats-run-heading')?.focus({ preventScroll: true });
    return () => element?.close();
  }, []);
  return <dialog className="stats-dialog" ref={dialog} aria-labelledby="stats-run-heading" onCancel={(event) => {
    event.preventDefault();
    back();
  }} onKeyDown={(event) => {
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], summary')]
      .filter((control) => control.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    const active = document.activeElement;
    if (event.shiftKey ? active === first || active?.id === 'stats-run-heading' : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }}>
    {children}
  </dialog>;
}

function RunDetail({ run, number, playerName, playerId, grownups, back }: {
  run: ArcadeRun; number: number; playerName: string; playerId: string; grownups: boolean; back: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const description = describeCategory(run.category);
  const suggestion = suggestPractice(run);
  const { firstTries, times } = run;
  const correct = firstTries ? countFirstTries(firstTries) : 0;
  const recorded = firstTries?.length ?? 0;
  return (
    <section className="stats-page stats-detail" data-game={description?.game} aria-labelledby="stats-run-heading">
      <header className="card stats-overview">
        <button type="button" onClick={back}>Back to Stats</button>
        <h2 id="stats-run-heading" tabIndex={-1}>{grownups ? `More Stats: Run #${number}` : 'Your answers'}</h2>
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
              <div><dt>Mode</dt><dd>Practice, no time limit</dd></div>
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

export function ArcadeStats({ initialRunId }: { initialRunId: string | null }) {
  const [roster] = useState(statsPlayers);
  function readLocation() {
    const params = new URLSearchParams(window.location.search);
    return { detailId: params.get('detail'), playerId: params.get('player'), grownups: params.get('audience') === 'grownups',
      day: parseDayParam(params.get('day')) };
  }
  const [{ detailId, playerId, grownups, day }, setLocation] = useState(readLocation);
  const player = statsPlayer(playerId, roster);
  const playerName = roster.warning ? 'Unverified player'
    : player === undefined ? 'Unavailable player' : player?.name ?? 'Guest';
  const canChangeStats = player !== undefined && roster.snapshot !== undefined;
  const selectedPlayerId = player?.id ?? guestStatsId;
  const playerIds = roster.players.map(({ id }) => id);
  if (roster.guest || player === null) playerIds.push(guestStatsId);
  const [reload, setReload] = useState(0);
  const retentionReview = useRef<HTMLDetailsElement>(null);
  const loaded = useMemo(() => player === undefined
    ? { history: null, archived: [], starred: new Set<string>(), pendingRuns: [], trimCount: 0, incomplete: false, archiveWarning: '', warning: 'This player is no longer available.' }
    : loadArcadeHistory(playerStorage(undefined, player)), [player, reload]);
  const { history, warning, archiveWarning, trimCount, starred, incomplete, pendingRuns } = loaded;
  const allRuns = useMemo(() => savedRuns(loaded), [loaded]);
  const numbers = useMemo(() => {
    const counts = new Map<GameId | undefined, number>();
    const result = new Map<string, number>();
    for (const run of [...allRuns.slice().reverse(), ...pendingRuns.slice().reverse()]) {
      const game = describeCategory(run.category)?.game;
      const number = (counts.get(game) ?? 0) + 1;
      counts.set(game, number);
      result.set(run.id, number);
    }
    return result;
  }, [allRuns, pendingRuns]);
  const detail = allRuns.find(({ id }) => id === detailId) ?? pendingRuns.find(({ id }) => id === detailId);
  function gameFromUrl(params: URLSearchParams, isDay: boolean, findLinkedRun: () => ArcadeRun | undefined): GameFilter | undefined {
    const explicitGame = gameFromSlug(params.get('game'));
    if (explicitGame) return explicitGame;
    if (isDay) return 'all';
    const run = findLinkedRun();
    return run && describeCategory(run.category)?.game;
  }
  const [gameChoice, setGameChoice] = useState(() =>
    gameFromUrl(new URLSearchParams(window.location.search), day !== null,
      () => detail ?? allRuns.find(({ id }) => id === initialRunId) ?? pendingRuns.find(({ id }) => id === initialRunId)));
  function tabFromUrl(params: URLSearchParams): StatsTab {
    const tab = params.get('tab');
    if (tab === 'Overview' || tab === 'Progress' || tab === 'History') return tab;
    return params.has('run') ? 'Progress' : 'Overview';
  }
  const [tab, setTab] = useState(() => tabFromUrl(new URLSearchParams(window.location.search)));
  const [progressMode, setProgressMode] = useState<'Accuracy' | 'Timing'>('Accuracy');
  const [finishId, setFinishId] = useState(detail?.id ?? initialRunId);
  const [linkedRunId, setLinkedRunId] = useState(initialRunId);
  const [resetting, setResetting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const dayOpener = useRef<HTMLButtonElement>(null);
  const overview = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLButtonElement>(null);
  const gamePicker = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const onPopState = () => {
      const next = readLocation();
      const params = new URLSearchParams(window.location.search);
      const runId = params.get('run');
      setLocation(next);
      setTab(tabFromUrl(params));
      setGameChoice(gameFromUrl(params, next.day !== null, () => {
        if (!next.detailId && !runId) return;
        const nextPlayer = statsPlayer(next.playerId, roster);
        if (nextPlayer === undefined) return;
        const loaded = loadArcadeHistory(playerStorage(undefined, nextPlayer));
        const runs = [...savedRuns(loaded), ...loaded.pendingRuns];
        return runs.find(({ id }) => id === next.detailId) ?? runs.find(({ id }) => id === runId);
      }));
      if (runId !== null) setFinishId(next.detailId ?? runId);
      else if (!next.detailId && linkedRunId !== null) setFinishId(null);
      setLinkedRunId(runId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [linkedRunId]);

  useLayoutEffect(() => {
    if (detailId || !returnTo.current) return;
    (returnTo.current.isConnected ? returnTo.current : overview.current)?.focus({ preventScroll: true });
    returnTo.current = null;
  }, [detailId]);

  function openRun(run: ArcadeRun, opener: HTMLButtonElement) {
    returnTo.current = opener;
    setFinishId(run.id);
    const url = new URL(window.location.href);
    const gameSlug = game === 'all' ? game : gameCatalog[game].slug;
    if (selected && day === null && tab === 'Progress' && panel.current?.contains(opener)) {
      url.searchParams.set('run', selected.id);
      url.searchParams.set('player', selectedPlayerId);
      url.searchParams.set('game', gameSlug);
      window.history.replaceState(window.history.state, '', url);
      setLinkedRunId(selected.id);
    }
    url.searchParams.set('detail', run.id);
    url.searchParams.set('player', selectedPlayerId);
    url.searchParams.set('game', gameSlug);
    window.history.pushState({ fromStats: true }, '', url);
    setLocation({ detailId: run.id, playerId: selectedPlayerId, grownups, day });
  }

  function showDay(next: number | null) {
    const url = new URL(window.location.href);
    if (next === null) url.searchParams.delete('day');
    else url.searchParams.set('day', dayParam(next));
    if (game !== 'all') url.searchParams.set('game', gameCatalog[game].slug);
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
    requestAnimationFrame(() => (dayOpener.current?.isConnected ? dayOpener.current : overview.current)?.focus());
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
    if (player === undefined || !canChangeStats || resetting || saving) return;
    const name = player?.name;
    const question = name
      ? `Reset ${name}'s arcade stats? This permanently deletes ${name}'s finished runs, including starred runs, and arcade best times in this browser. Practice records, settings and other players' stats stay.`
      : 'Reset arcade stats? This permanently deletes finished runs, including starred runs, and arcade best times in this browser. Practice records and settings will stay.';
    if (!window.confirm(question)) return;
    setResetting(true);
    setSaveMessage('');
    const result = await resetArcadeHistory(() => statsWriteStorage(player, undefined, roster.snapshot));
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
    setSaveMessage(result.warning || 'Arcade stats reset.');
    setResetting(false);
  }
  function movePlayer(step: -1 | 1) {
    const index = playerIds.indexOf(selectedPlayerId);
    const id = playerIds[(index + step + playerIds.length) % playerIds.length];
    const url = new URL(window.location.href);
    url.searchParams.set('player', id);
    url.searchParams.set('tab', tab);
    url.searchParams.delete('run');
    url.searchParams.delete('detail');
    window.history.replaceState(window.history.state, '', url);
    setLocation({ detailId: null, playerId: id, grownups, day });
    setLinkedRunId(null);
    setFinishId(null);
    setSaveMessage('');
    returnTo.current = null;
  }
  function chooseGame(id: GameFilter) {
    if (id === game) return;
    const url = new URL(window.location.href);
    url.searchParams.set('game', id === 'all' ? id : gameCatalog[id].slug);
    url.searchParams.set('tab', tab);
    url.searchParams.delete('run');
    window.history.replaceState(window.history.state, '', url);
    setGameChoice(id);
    setLinkedRunId(null);
    setFinishId(null);
  }
  function chooseTab(next: StatsTab, focusPanel = false) {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url);
    setTab(next);
    if (focusPanel) requestAnimationFrame(() => panel.current?.focus());
  }

  function chooseAudience(parent: boolean) {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('game') && game !== 'all') url.searchParams.set('game', gameCatalog[game].slug);
    if (!url.searchParams.has('tab')) url.searchParams.set('tab', tab);
    if (parent) url.searchParams.set('audience', 'grownups');
    else url.searchParams.delete('audience');
    window.history.pushState(null, '', url);
    setLocation(readLocation());
  }

  async function changeRetention(change?: { id: string; starred: boolean }) {
    if (player === undefined || !canChangeStats || saving || resetting) return;
    const startedInReview = retentionReview.current?.contains(document.activeElement);
    setSaving(true);
    setSaveMessage('');
    const target = () => statsWriteStorage(player, undefined, roster.snapshot);
    let result = await updateArcadeStars(target, change ?? { reviewedIds: pendingRuns.map(({ id }) => id) });
    if (change && result.review?.length) {
      const runs = result.review.map((run) => {
        const description = describeCategory(run.category);
        const gameName = description ? gameCatalog[description.game].name : 'Arcade';
        const number = numbers.get(run.id);
        return `${gameName} run${number === undefined ? '' : ` #${number}`} from ${dateLabel.format(run.date)}`;
      });
      const removesChosenRun = result.review.some(({ id }) => id === change.id);
      const question = removesChosenRun ? 'Remove this star and permanently delete this run?'
        : 'Remove this star? This keeps the run you unstarred but permanently deletes an older run.';
      if (!window.confirm(`${question}\n\n${runs.join('\n')}`)) {
        setSaving(false);
        return;
      }
      result = await updateArcadeStars(target, { ...change, reviewedIds: result.review.map(({ id }) => id) });
    }
    if (result.review !== null || !result.warning) {
      const review = retentionReview.current;
      if (review?.open) {
        const restoreFocus = startedInReview && (document.activeElement === document.body || review.contains(document.activeElement));
        review.open = false;
        if (restoreFocus) {
          requestAnimationFrame(() => (retentionReview.current?.querySelector('summary') ?? overview.current)?.focus());
        }
      }
      setReload((revision) => revision + 1);
    }
    if (result.review !== null) {
      if (change) {
        setSaveMessage('Saved history changed. No runs were removed. Try removing the star again.');
      } else {
        setSaveMessage(result.review.length
          ? 'Saved history changed. No runs were removed. Reopen the review to see the refreshed list before updating again.'
          : 'Saved history changed. No runs were removed, and none need updating now.');
      }
    } else if (!result.warning) {
      if (!change) setSaveMessage('Updated saved history. The 10 latest unstarred runs and all starred runs are kept.');
    }
    if (result.warning) setSaveMessage(result.warning);
    setSaving(false);
  }

  const game = gameChoice ?? 'all';
  const scopedRuns = useMemo(() => allRuns.filter((run) =>
    game === 'all' || describeCategory(run.category)?.game === game).reverse(), [allRuns, game]);
  const days = useMemo(() => recordedDays(scopedRuns), [scopedRuns]);
  const allTotals = useMemo(() => summarizeArcadeRuns(allRuns), [allRuns]);
  const totals = useMemo(() => summarizeArcadeRuns(scopedRuns), [scopedRuns]);
  const latest = scopedRuns.at(-1);
  const selected = scopedRuns.find(({ id }) => id === finishId) ?? (linkedRunId === null ? latest : undefined);
  const pendingEntry = pendingRuns.find((run) => run.id === linkedRunId && run.id === finishId
    && (game === 'all' || describeCategory(run.category)?.game === game));
  const latestDescription = latest && describeCategory(latest.category);
  const earlier = selected && summarizeArcadeRuns(scopedRuns.filter((run) => run.category === selected.category && run.date < selected.date));
  const detailNumber = detail && numbers.get(detail.id);

  return (<>
    <section className={`stats-page stats-redesign${grownups ? ' stats-grownups' : ' stats-kids'}`} aria-labelledby="stats-heading">
      <header className="stats-header">
        <h2 id="stats-heading" ref={overview} tabIndex={-1}>{grownups ? 'Grown-up stats' : 'My progress'}</h2>
        <div className="stats-switch" role="group" aria-label="Stats audience">
          <button type="button" aria-pressed={!grownups} onClick={() => { if (grownups) chooseAudience(false); }}>Kid</button>
          <button type="button" aria-pressed={grownups} onClick={() => { if (!grownups) chooseAudience(true); }}>Parent</button>
        </div>
        {grownups && player !== undefined && !roster.warning &&
          <ParentSettings key={selectedPlayerId} player={player} explicitPlayer={playerId !== null} />}
        <a className="stats-link stats-back-lobby" href="./"><span aria-hidden="true">←</span> Back to lobby</a>
      </header>
      <div className="stats-filters stats-top-controls">
        <div className="stats-player" role="group" aria-labelledby="stats-player-label">
          <p id="stats-player-label" className="stats-player-label">{!roster.warning && playerIds.length > 1 ? 'Change player' : 'Player'}</p>
          {!roster.warning && playerIds.length > 1 && <button type="button" aria-label="Previous player"
            className="stats-player-prev" disabled={resetting || saving} onClick={() => movePlayer(-1)}>←</button>}
          <h3 id="stats-player-name" aria-live="polite">{playerName}</h3>
          {!roster.warning && playerIds.length > 1 && <button type="button" aria-label="Next player"
            className="stats-player-next" disabled={resetting || saving} onClick={() => movePlayer(1)}>→</button>}
          {!roster.warning && playerIds.length === 1 && <p className="stats-player-help stats-note">Only one player available. Add a player from the lobby.</p>}
        </div>
        {history && day === null && <button type="button" className="stats-days-button" onClick={(event) => {
          dayOpener.current = event.currentTarget;
          goToDay(days.at(-1) ?? localDay(Date.now()));
        }}>Games by day</button>}
      </div>
      <div className="stats-game-picker">
        <label>Game
          <select ref={gamePicker} value={game === 'all' ? game : gameCatalog[game].slug} onChange={(event) => {
            const next = gameFromSlug(event.currentTarget.value);
            if (next) chooseGame(next);
          }}>
            <option value="all">All games</option>
            {gameIds.map((id) => <option key={id} value={gameCatalog[id].slug}>{gameCatalog[id].name}</option>)}
          </select>
        </label>
        {game !== 'all' && <button type="button" onClick={() => {
          chooseGame('all');
          gamePicker.current?.focus();
        }}>Clear game filter</button>}
      </div>
      <nav className="stats-tabs" aria-label="Stats sections">
        {(Object.keys(statsTabs) as StatsTab[]).map((name) => <button key={name} type="button" aria-current={tab === name ? 'page' : undefined}
          aria-controls="stats-tab-panel" onClick={() => { if (day !== null) showDay(null); chooseTab(name, true); }}>
          <span aria-hidden="true">{statsTabs[name]}</span>{name}
        </button>)}
      </nav>
      {history && day !== null && <DayStats day={day} allRuns={scopedRuns} days={days} numbers={numbers}
        playerName={playerName} grownups={grownups} incomplete={incomplete}
        goToDay={goToDay} close={closeDay} openRun={openRun} />}
      {archiveWarning && <p role="status">{archiveWarning}</p>}
      {roster.warning && <p role="status">{roster.warning} {statsOwnershipWarning}</p>}
      {trimCount > 0 && <section className="stats-section stats-retention" aria-label="Saved history update">
        <p>Stats now show the 10 latest unstarred runs per player, plus all starred runs. Updating history permanently removes {runsLabel(trimCount)} outside that limit.</p>
        <details key={selectedPlayerId} ref={retentionReview}>
          <summary>Review older runs before updating</summary>
          <ul className="stats-history-cards" aria-label="Older runs">
            {pendingRuns.map((run) => {
              const description = describeCategory(run.category);
              return <li key={run.id}>
                <strong>{description && gameCatalog[description.game].name}</strong>
                <p className="stats-note"><time dateTime={new Date(run.date).toISOString()}>{dateLabel.format(run.date)}</time></p>
                <button type="button" onClick={(event) => openRun(run, event.currentTarget)}>View run</button>{' '}
                <button type="button" disabled={!canChangeStats || saving || resetting}
                  onClick={() => changeRetention({ id: run.id, starred: true })}>Star run</button>
              </li>;
            })}
          </ul>
          <button type="button" onClick={() => changeRetention()} disabled={!canChangeStats || saving || resetting}>Update saved history</button>
        </details>
      </section>}
      {saveMessage && <p role="status">{saveMessage}</p>}
      {!history ? <p role="status">{warning}</p> :
        <div id="stats-tab-panel" className="stats-tab-panel" ref={panel} tabIndex={-1} role="region" aria-label={tab} hidden={day !== null}>
          {tab === 'Overview' && <>
            <div className="stats-overview-grid">
              <OverviewSection parent={grownups} label="Scores & play">
                <div className="stats-metric-grid">
                  <button type="button" className="stats-metric" onClick={() => { setProgressMode('Accuracy'); chooseTab('Progress', true); }}>
                    <span aria-hidden="true">{'\u25ce'}</span><strong>{totals.recorded ? accuracyLabel(totals.firstTry, totals.recorded) : '—'}</strong><span>First-try accuracy</span>
                  </button>
                  <div className="stats-metric"><span aria-hidden="true">{'\u2713'}</span><strong>{totals.rounds}</strong><span>Questions solved</span></div>
                  <div className="stats-metric"><span aria-hidden="true">{'\u25c8'}</span><strong>{totals.byGame.size}</strong><span>Games played</span></div>
                  <button type="button" className="stats-metric" onClick={() => chooseTab('History', true)}>
                    <span aria-hidden="true">{'\u25f7'}</span><strong>{scopedRuns.length}</strong><span>Saved runs</span>
                  </button>
                </div>
                {totals.recorded < totals.rounds && <p className="stats-note">First-try scores were saved for {totals.recorded} of {totals.rounds} questions.</p>}
              </OverviewSection>
              <OverviewSection parent={grownups} label="Streak & time">
                <div className="stats-metric-grid">
                  <div className="stats-metric"><span aria-hidden="true">{'\u26a1'}</span><strong>{recordedDayStreak(scopedRuns)}</strong><span>Recorded-day streak</span></div>
                  <div className="stats-metric"><span aria-hidden="true">{'\u25f4'}</span><strong>{totalTime(totals.milliseconds)}</strong><span>Time in saved rounds</span></div>
                </div>
              </OverviewSection>
              <OverviewSection parent={grownups} label="Game mix">
                <PlayMix counts={allTotals.byGame} game={game} chooseGame={chooseGame} />
              </OverviewSection>
              <OverviewSection parent={grownups} label="Latest game">
                {latest && latestDescription ? <div className="stats-latest">
                  <strong><span className="stats-game-icon" aria-hidden="true">{gameIcons[latestDescription.game]}</span> {gameCatalog[latestDescription.game].name}</strong>
                  <time dateTime={new Date(latest.date).toISOString()}>{dateLabel.format(latest.date)}</time>
                  <p className="stats-note">{latest.firstTries
                    ? `${scoreLabel(countFirstTries(latest.firstTries), latest.firstTries.length)} first try` : 'First-try score not recorded'}</p>
                  <button type="button" onClick={(event) => openRun(latest, event.currentTarget)}>View latest run</button>
                </div> : <p className="stats-note">No saved runs yet. <a className="stats-link" href="./?game=arcade">Play Arcade</a></p>}
              </OverviewSection>
            </div>
          </>}
          {tab === 'Progress' && !selected && pendingEntry ? <section className="stats-section">
            <p>This linked run is outside recent history and still available until saved history is updated.</p>
            <button type="button" onClick={(event) => openRun(pendingEntry, event.currentTarget)}>View linked run</button>
          </section> : tab === 'Progress' && !selected && linkedRunId !== null ? <section className="card progress-empty">
            <h3>This run is unavailable</h3>
            <p role="status">This run is no longer available for this player.</p>
          </section> : tab === 'Progress' && (grownups ? <>
            <div className="stats-switch" role="group" aria-label="Progress view">
              <button type="button" aria-pressed={progressMode === 'Accuracy'} onClick={() => setProgressMode('Accuracy')}>Accuracy</button>
              <button type="button" aria-pressed={progressMode === 'Timing'} onClick={() => setProgressMode('Timing')}>Timing</button>
            </div>
            {selected ? <>
              <label className="stats-run-picker">Compare settings
                <select value={selected.category} onChange={(event) => {
                  const run = scopedRuns.filter(({ category }) => category === event.target.value).at(-1);
                  if (run) setFinishId(run.id);
                }}>
                  {[...new Set(scopedRuns.map(({ category }) => category))].map((category) => {
                    const description = describeCategory(category);
                    return <option key={category} value={category}>{description && `${gameCatalog[description.game].name} · ${description.label}`}</option>;
                  })}
                </select>
              </label>
              {progressMode === 'Accuracy' ? <FirstTryChart runs={scopedRuns} selected={selected} chooseRun={setFinishId} openDay={openDay}>
                {earlier && earlier.recorded > 0 && <p className="stats-note">Earlier first-try accuracy at these settings: {accuracyLabel(earlier.firstTry, earlier.recorded)}</p>}
              </FirstTryChart> : <TimingProgress runs={scopedRuns} selected={selected} settings={history.categories[selected.category]} chooseRun={setFinishId} />}
              <button type="button" onClick={(event) => openRun(selected, event.currentTarget)}>View selected run</button>
            </> : <p className="stats-note">No saved runs yet.</p>}
          </> : <MyProgress key={`${selectedPlayerId}:${game}:${reload}`} runs={scopedRuns} allGames={game === 'all'} numbers={numbers}
            selected={selected} playerId={selectedPlayerId} chooseRun={setFinishId} openRun={openRun} openDay={openDay} />)}
          {tab === 'History' && <RunHistory key={selectedPlayerId} runs={scopedRuns} numbers={numbers} starred={starred} busy={!canChangeStats || saving || resetting}
            toggleStar={(run) => changeRetention({ id: run.id, starred: !starred.has(run.id) })} openRun={openRun} openDay={openDay} />}
        </div>}
      {grownups &&
      <footer className="stats-footer">
        <button type="button" onClick={resetStats} disabled={!canChangeStats || resetting || saving || (!archiveWarning && !allRuns.length)}>
          {resetting ? 'Resetting stats...' : 'Reset stats'}
        </button>
      </footer>}
    </section>
    {detailId !== null && <StatsDialog back={back}>{detail && detailNumber !== undefined
      ? <RunDetail key={`${selectedPlayerId}:${detail.id}`} run={detail} number={detailNumber}
        playerName={playerName} playerId={selectedPlayerId} grownups={grownups} back={back} />
      : <section className="stats-page stats-section">
        <h2 id="stats-run-heading" tabIndex={-1}>More Stats</h2>
        <p role="status">{warning || 'This run is no longer available for this player.'}</p>
        <button type="button" onClick={back}>Back to Stats</button>
      </section>}</StatsDialog>}
  </>);
}
