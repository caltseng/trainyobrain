import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ArcadeCelebration } from './ArcadeCelebration.tsx';
import { ArrayMultiply } from './ArrayMultiply.tsx';
import { arrayArcadeCategory } from './array-multiply.ts';
import { FractionNotation } from './FractionNotation.tsx';
import { FractionSprint } from './FractionSprint.tsx';
import { fractionArcadeCategory } from './fraction-sprint.ts';
import { LobbyCustomize, type LobbySettings } from './LobbyCustomize.tsx';
import { lobbyDifficulty, type DifficultySettings } from './lobby-difficulty.ts';
import { GameSoundToggle, GameSoundWarning, useGameSound } from './GameSound.tsx';
import { GameRules, GameWithRules } from './GameRules.tsx';
import { gradeSuggestions } from './grades.ts';
import { gameFilters, loadAnimatedPreviews, loadMostPlayed, loadPreferredGameFilter, type GameFilter } from './display-preferences.ts';
import { GridSum } from './GridSum.tsx';
import { LivingArtwork } from './LivingArtwork.tsx';
import { LobbyMenu } from './LobbyMenu.tsx';
import { flightWarning, historyWarning, mixedRow, mostPlayed, playSession, saveMostPlayedFlight } from './most-played.ts';
import { NumberBonds } from './NumberBonds.tsx';
import { bondSettingsError } from './number-bonds.ts';
import { Quicksum } from './Quicksum.tsx';
import { TenFrame } from './TenFrame.tsx';
import { WordMix } from './WordMix.tsx';
import { MissingNumber } from './MissingNumber.tsx';
import { missingNumberCategory } from './missing-number.ts';
import { FirstLetter } from './FirstLetter.tsx';
import { firstLetterCategory } from './first-letter.ts';
import { PicturePick } from './PicturePick.tsx';
import { picturePickArcadeCategory } from './picture-pick.ts';
import { nextArcadeCelebration, validArcadeRounds, type ArcadeCelebrationVariant } from './arcade.ts';
import { averageTime, countFirstTries, gameCatalog, gameIds, saveArcadeRun, type AnswerReview, type GameId } from './arcade-stats.ts';
import { playerSettings, type GameSettings, type PlayMode } from './player-settings.ts';
import type { PracticeSuggestion } from './practice-suggestion.ts';
import { cannotSave } from './storage-warnings.ts';
import { advanceDelay, secondsLabel } from './timing.ts';
import { isInGameViewport } from './focus.ts';
import { PlayerBadge, PlayerBar, PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer, guestStatsId, newId, playerStorage } from './players.ts';

const games = {
  grid: { tiles: ['7', '2', '5', '3', '8', '1', '9', '4', '6'], hint: 'Find 10s to lock in' },
  frame: { tiles: ['1', '1', '1', '1', '1', '1', '1', '0', '0', '0'], hint: 'Count dots or fill the frame' },
  bonds: { tiles: ['3', '2', '5'], hint: 'Find three numbers that fit' },
  quicksum: { tiles: ['1', '+', '4', '?'], hint: 'Add fast, pick the total' },
  wordmix: { tiles: ['X', 'M', 'I'], hint: 'Use the clue to make a word' },
  missing: { tiles: ['3', '?', '5'], hint: 'Find the missing number' },
  firstletter: { tiles: ['A', 'B', 'C'], hint: 'Match a picture to its first letter or combo' },
  picturepick: { tiles: [], hint: 'Match a picture to the right word' },
  multiply: { tiles: ['', '', '', '', '', ''], hint: 'Match the dots to a multiplication' },
  fraction: { tiles: ['+', ''], hint: 'Add or subtract fractions' },
};
const lobbyGameIds: GameId[] = ['quicksum', ...gameIds.filter((id) => id !== 'quicksum')];
const readingGames: GameId[] = ['wordmix', 'firstletter', 'picturepick'];

function matchesFilter(id: GameId, filter: GameFilter) {
  return filter === 'All' || readingGames.includes(id) === (filter === 'Reading');
}

function firstGame(filter: GameFilter = 'All') {
  const grade = currentPlayer()?.grade;
  return (grade && gradeSuggestions[grade].find((id) => matchesFilter(id, filter)))
    || lobbyGameIds.find((id) => matchesFilter(id, filter)) || lobbyGameIds[0];
}

function loadSettings(): LobbySettings & { store: ReturnType<typeof playerSettings>; warning: string } {
  const store = playerSettings();
  const saved = store.read();
  const grid = saved.game('grid');
  const frame = saved.game('frame');
  const bonds = saved.game('bonds');
  const multiply = saved.game('multiply');
  return {
    store,
    mode: saved.mode,
    rounds: Object.fromEntries(gameIds.map((id) => [id, saved.rounds(id)])),
    grid: grid.value,
    frame: frame.value,
    bonds: bonds.value,
    quicksum: saved.game('quicksum').value,
    wordmix: saved.game('wordmix').value,
    picturepick: saved.game('picturepick').value,
    multiply: multiply.value,
    fraction: saved.game('fraction').value,
    warning: saved.warning || grid.warning || frame.warning || bonds.warning || multiply.warning,
  };
}

function GameArt({ game }: { game: GameId }) {
  return (
    <span className="game-art" aria-hidden="true">
      {game === 'picturepick' && <span><img src="./first-letter/cat.svg" width="48" height="48" alt="" /></span>}
      {games[game].tiles.map((tile, index) => (
        <span key={index} data-filled={game === 'frame' ? tile === '1' : undefined}>
          {game === 'fraction' && index === 1 ? <FractionNotation value={{ numerator: 1, denominator: 2 }} />
            : game !== 'frame' && tile}
        </span>
      ))}
    </span>
  );
}

const motionQuery = '(prefers-reduced-motion: no-preference)';

function subscribeToMotion(onChange: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function allowsMotion() {
  return window.matchMedia(motionQuery).matches;
}

function HeroArtwork({ game, enabled }: { game: GameId; enabled: boolean }) {
  const canAnimate = useSyncExternalStore(subscribeToMotion, allowsMotion);
  return enabled && canAnimate ? <LivingArtwork key={game} game={game} /> : <GameArt game={game} />;
}

function ArcadeProgress({ completed, rounds }: { completed: number; rounds: number }) {
  const progress = completed / rounds;
  const segmented = rounds <= 12;
  const player = currentPlayer();

  return (
    <div className="arcade-progress">
      <span className="visually-hidden" role="status" aria-atomic="true">
        {completed} of {rounds} rounds completed
      </span>
      <div className="arcade-track" aria-hidden="true" style={{ '--progress': progress } as CSSProperties}>
        <div className="arcade-rail">
          {segmented ? Array.from({ length: rounds }, (_, index) => (
            <span className="arcade-segment" data-filled={index < completed} key={index} />
          )) : <span className="arcade-segment arcade-segment-continuous" />}
        </div>
        {player
          ? <PlayerBadge player={player} className="arcade-runner" />
          : <img className="arcade-runner" src="./brand/trainyobrain-mark.svg" width="28" height="28" alt="" />}
      </div>
      <svg className="arcade-finish" aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
        <path fill="none" stroke="currentColor" d="M2.5 17V2.5h12v8h-12" />
        <path fill="currentColor" d="M3 3h4v4H3zm8 0h3v4h-3zM7 7h4v3H7z" />
      </svg>
      <span className="arcade-count" aria-hidden="true">{completed}/{rounds}</span>
    </div>
  );
}

export function TrainingHome({ onActiveGame, initialMode, initialPractice, focusLobby, entryWarning }: {
  onActiveGame: (id?: string) => void;
  initialMode?: PlayMode;
  initialPractice?: PracticeSuggestion;
  focusLobby?: boolean;
  entryWarning?: string;
}) {
  const { prepare, cancel, release, reset } = useGameSound();
  const [preferredFilter, setPreferredFilter] = useState(loadPreferredGameFilter);
  const [gameFilter, setGameFilter] = useState<GameFilter>(() =>
    initialPractice && !matchesFilter(initialPractice.game, preferredFilter.value) ? 'All' : preferredFilter.value);
  const [game, setGame] = useState(() => initialPractice?.game ?? firstGame(gameFilter));
  const [practiceDraft, setPracticeDraft] = useState(initialPractice !== undefined);
  const [settings, setSettings] = useState(() => {
    const saved = loadSettings();
    if (initialPractice) {
      return { ...saved, ...initialPractice.settings, mode: 'regular' as const,
        bonds: { ...saved.bonds, ...initialPractice.settings.bonds } };
    }
    return initialMode ? { ...saved, mode: initialMode } : saved;
  });
  const { store, mode, grid, frame, bonds, quicksum, wordmix, multiply, fraction, picturepick } = settings;
  const settingsPlayer = useRef(currentPlayer()?.id);
  const settingsGrade = useRef(currentPlayer()?.grade);
  const [playing, setPlaying] = useState(false);
  const [flight, setFlight] = useState(loadMostPlayed);
  const [animatedPreviews, setAnimatedPreviews] = useState(loadAnimatedPreviews);
  const rounds = settings.rounds[game];
  const hasGameSettings = game !== 'missing' && game !== 'firstletter';
  const [customizing, setCustomizing] = useState(false);
  const customizeTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [playerMessage, setPlayerMessage] = useState('');
  const [completed, setCompleted] = useState<number | null>(null);
  const [result, setResult] = useState<{ id: string; playerId: string; average: number; best: boolean; warning: string } | null>(null);
  const run = useRef<{
    category: string;
    times: number[];
    firstTries: boolean[];
    answers: AnswerReview[][];
    retried: boolean;
    player: ReturnType<typeof currentPlayer>;
    storage: ReturnType<typeof playerStorage>;
    record: ReturnType<typeof playSession>;
  } | null>(null);
  const [summaryCelebration, setSummaryCelebration] = useState<ArcadeCelebrationVariant | 'best' | null>(null);
  const [summaryDue, setSummaryDue] = useState(false);
  const [paused, setPaused] = useState(false);
  const [handoffGame, setHandoffGame] = useState<GameId | null>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const arcadeSummaryFocus = useRef<'heading' | 'sound' | null>(null);
  const summaryActions = useRef<HTMLDivElement>(null);
  const handoffHeading = useRef<HTMLHeadingElement>(null);
  const lobbyHeading = useRef<HTMLHeadingElement>(null);
  const setupHeading = useRef<HTMLHeadingElement>(null);
  const gamePicker = useRef<HTMLFieldSetElement>(null);
  const returnFocus = useRef<'picker' | 'setup' | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const finished = completed === rounds;

  useLayoutEffect(() => {
    if (focusLobby) lobbyHeading.current?.focus();
  }, [focusLobby]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('flight') !== 'most-played') return;
    if (!currentPlayer()?.grade) changeFlight(true);
    url.searchParams.delete('flight');
    window.history.replaceState(window.history.state, '', url);
  }, []);

  function changeFlight(enabled: boolean) {
    try {
      saveMostPlayedFlight(enabled);
      setFlight({ enabled, warning: '' });
    } catch {
      setFlight((previous) => ({ ...previous, warning: flightWarning }));
    }
  }

  useEffect(() => {
    const restorePreferences = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      reloadPreferredFilter();
      setFlight(loadMostPlayed());
      setAnimatedPreviews(loadAnimatedPreviews());
    };
    window.addEventListener('pageshow', restorePreferences);
    return () => window.removeEventListener('pageshow', restorePreferences);
  }, [preferredFilter.value, game, practiceDraft, mode]);

  useLayoutEffect(() => {
    onActiveGame(playing ? gameCatalog[game].slug : undefined);
  }, [game, playing, onActiveGame]);

  useEffect(() => {
    if (!finished || paused) return;
    const timer = window.setTimeout(() => setSummaryDue(true), advanceDelay);
    return () => window.clearTimeout(timer);
  }, [finished, paused]);

  // A best run gets one combined celebration without advancing the ordinary rotation.
  useEffect(() => {
    if (paused || !summaryDue || !result || summaryCelebration) return;
    const active = document.activeElement;
    const board = `.play-area[data-game="${game}"]`;
    arcadeSummaryFocus.current = active?.matches(`${board} .frame-feedback`) ? 'heading'
      : active?.matches(`${board} button[role="switch"].sound-toggle`) ? 'sound' : null;
    setSummaryCelebration(result.best ? 'best' : nextArcadeCelebration());
  }, [paused, summaryDue, result, summaryCelebration, game]);

  useLayoutEffect(() => {
    if (summaryCelebration && result) {
      if (game !== 'quicksum' && game !== 'wordmix' && game !== 'firstletter' && game !== 'picturepick') summary.current?.focus();
      else if (document.activeElement === document.body) {
        const target = arcadeSummaryFocus.current === 'heading' ? summary.current
          : arcadeSummaryFocus.current === 'sound' ? summaryActions.current?.querySelector<HTMLButtonElement>('.sound-toggle') ?? null : null;
        if (isInGameViewport(target)) target.focus({ preventScroll: true });
      }
      arcadeSummaryFocus.current = null;
    }
    else if (handoffGame) handoffHeading.current?.focus();
    else if (!playing && returnFocus.current) {
      if (returnFocus.current === 'setup') setupHeading.current?.focus();
      else {
        const picker = gamePicker.current;
        picker?.querySelector<HTMLInputElement>('input:checked')?.focus();
      }
      returnFocus.current = null;
    }
  }, [summaryCelebration, result, playing, game, handoffGame]);

  useLayoutEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);

  function onComplete(milliseconds: number) {
    const current = run.current;
    if (!current || current.times.length >= rounds) return;
    current.times.push(milliseconds);
    current.firstTries.push(!current.retried);
    current.retried = false;
    if (current.times.length === rounds) {
      const id = newId();
      const average = averageTime(current.times);
      let destination: string | undefined;
      const deferLink = (event: MouseEvent) => {
        if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
        event.preventDefault();
        destination = link.href;
      };
      const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
        event.preventDefault();
        event.returnValue = true;
      };
      document.addEventListener('click', deferLink);
      window.addEventListener('beforeunload', warnBeforeLeaving);
      const date = Date.now();
      void Promise.all([
        saveArcadeRun({ id, date, category: current.category, times: current.times, firstTries: current.firstTries,
          answers: current.answers }, current.storage),
        current.record(date),
      ]).then(([saved, warning]) => {
        document.removeEventListener('click', deferLink);
        window.removeEventListener('beforeunload', warnBeforeLeaving);
        setResult({ id, playerId: current.player?.id ?? guestStatsId, average, best: saved.best,
          warning: [saved.warning, warning].filter(Boolean).join(' ') });
        if (destination && !saved.warning) window.location.assign(destination);
      });
    }
    setCompleted(current.times.length);
  }

  function chooseGame(id: GameId) {
    if (practiceDraft && id !== game) {
      reloadSettings();
      setPracticeDraft(false);
    }
    setGame(id);
    setError('');
  }

  function reloadPreferredFilter() {
    const next = loadPreferredGameFilter();
    setPreferredFilter(next);
    if (next.value === preferredFilter.value) return;
    setGameFilter(next.value);
    if (!matchesFilter(game, next.value)) chooseGame(firstGame(next.value));
  }

  function loadPlayerSettings() {
    reset();
    const next = loadPreferredGameFilter();
    setPreferredFilter(next);
    setGameFilter(next.value);
    setFlight(loadMostPlayed());
    setAnimatedPreviews(loadAnimatedPreviews());
    const player = currentPlayer();
    const samePlayer = settingsPlayer.current === player?.id;
    const gradeChanged = samePlayer && settingsGrade.current !== player?.grade;
    if ((!samePlayer && player?.grade) || !matchesFilter(game, next.value)) setGame(firstGame(next.value));
    else if (gradeChanged && player?.grade) {
      const featured = mixedRow(player.grade, lobbyGameIds);
      if (featured.last !== game && !featured.suggested.includes(game)) {
        setGame([featured.last, ...featured.suggested].find((id) => id && matchesFilter(id, next.value)) ?? firstGame(next.value));
      }
    }
    reloadSettings(samePlayer && !practiceDraft ? mode : undefined);
    setPracticeDraft(false);
    setSaveWarning('');
    setError('');
  }

  function reloadSettings(visitMode?: PlayMode) {
    const next = loadSettings();
    settingsPlayer.current = currentPlayer()?.id;
    settingsGrade.current = currentPlayer()?.grade;
    setSettings({ ...next, mode: visitMode ?? next.mode });
  }

  function backToLobby(reload = true) {
    release();
    if (reload && !practiceDraft) reloadSettings(mode);
    returnFocus.current = 'picker';
    run.current = null;
    setSummaryCelebration(null);
    setSummaryDue(false);
    setCompleted(null);
    setResult(null);
    setPlaying(false);
  }

  function switchAfterArcade(message?: string) {
    if (settingsPlayer.current === currentPlayer()?.id) return;
    setPlayerMessage(message ?? '');
    loadPlayerSettings();
    backToLobby(false);
    setHandoffGame(game);
  }

  function continueHandoff(game: GameId | null) {
    if (game && !matchesFilter(game, gameFilter)) setGameFilter('All');
    chooseGame(game ?? firstGame(gameFilter));
    if (game) {
      returnFocus.current = 'setup';
    }
    setHandoffGame(null);
  }

  function closeCustomize() {
    setCustomizing(false);
    customizeTrigger.current?.focus();
  }

  function startArcade() {
    cancel();
    const categories = {
      grid: `grid:${grid.level}:${grid.mode}`,
      frame: `frame:${frame.size}:${frame.mode}`,
      bonds: `bonds:${bonds.tiles}:${bonds.maximum}`,
      quicksum: `quicksum:${quicksum.addends}:${quicksum.maximum}`,
      wordmix: `wordmix:${wordmix}`,
      missing: missingNumberCategory,
      firstletter: firstLetterCategory,
      picturepick: picturePickArcadeCategory(picturepick),
      multiply: arrayArcadeCategory(multiply),
      fraction: fractionArcadeCategory(fraction),
    };
    const storage = playerStorage();
    run.current = { category: categories[game], times: [], firstTries: [], answers: [], retried: false,
      player: currentPlayer(), storage, record: playSession(game, storage) };
    setCompleted(0);
  }

  if (handoffGame) {
    const player = currentPlayer();
    return (
      <section className="card arcade-panel" data-game={handoffGame} aria-labelledby="arcade-handoff">
        <h2 id="arcade-handoff" ref={handoffHeading} tabIndex={-1}>{player ? `${player.name}'s turn` : 'Your turn'}</h2>
        <p>Play {gameCatalog[handoffGame].name} or pick something different.</p>
        <div className="arcade-summary-actions">
          <button type="button" className="primary" onClick={() => continueHandoff(handoffGame)}>Same game</button>
          <button type="button" onClick={() => continueHandoff(null)}>Choose a game</button>
        </div>
      </section>
    );
  }

  if (summaryCelebration && result) {
    return (
      <section className="card arcade-panel arcade-summary" data-game={game} aria-labelledby="arcade-summary">
        <h2 id="arcade-summary" ref={summary} tabIndex={-1}>
          {summaryCelebration === 'best' ? 'Arcade complete! Personal best!' : 'Arcade complete!'}
        </h2>
        <ArcadeCelebration variant={summaryCelebration} time={secondsLabel(result.average)} />
        <PlayerTag player={run.current?.player ?? null} className="summary-player" />
        <p>{gameCatalog[game].name}: {rounds} {rounds === 1 ? 'round' : 'rounds'} completed</p>
        <p>Average time per question: <strong>{secondsLabel(result.average)}</strong></p>
        {game === 'picturepick' && run.current &&
          <p>Correct on the first try: <strong>{countFirstTries(run.current.firstTries)} of {rounds}</strong></p>}
        {result.warning && <p role="status">{result.warning}</p>}
        <GameSoundWarning />
        <div className="arcade-summary-actions" ref={summaryActions}>
          <button type="button" className="primary" onClick={() => {
            startArcade();
            setSummaryCelebration(null);
            setSummaryDue(false);
            setResult(null);
          }}>Play again</button>
          <button type="button" onClick={() => backToLobby()}>Pick another game</button>
          <a className="stats-link" href={`?view=stats&game=${gameCatalog[game].slug}&run=${result.id}&player=${result.playerId}`}>Show stats</a>
          <GameSoundToggle />
        </div>
        <div className="switch-player">
          <PlayerBar switchPlayer onChange={switchAfterArcade} />
        </div>
      </section>
    );
  }

  if (playing) {
    const play = completed !== null ? {
      finished, onComplete,
      onWrongAnswer: () => {
        if (run.current) run.current.retried = true;
      },
      onAnswer: (prompt: string, submitted: string, correct?: string, step = 0) => {
        const current = run.current;
        if (!current || current.times.length >= rounds) return;
        const answers = current.answers[current.times.length] ??= [];
        const first = answers[step] ??= { prompt, submitted };
        first.correct ??= correct;
      },
    } : undefined;
    return (
      <>
        {(saveWarning || (!hasGameSettings && settings.warning)) && <p className="lobby-save-warning" role="status">{saveWarning || settings.warning}</p>}
        <GameSoundWarning />
        <GameWithRules game={game} arcade={completed !== null} finished={finished} onQuit={backToLobby} onPauseChange={(open) => {
          setPaused(open);
          if (open) setSummaryDue(false);
        }}>
          {completed !== null && <ArcadeProgress completed={completed} rounds={rounds} />}
          {game === 'grid' && <GridSum initialSettings={grid} arcade={play && { ...play, settings: grid }} />}
          {game === 'frame' && <TenFrame initialSettings={frame} arcade={play && { ...play, settings: frame }} />}
          {game === 'bonds' && <NumberBonds initialSettings={bonds} arcade={play && { ...play, settings: bonds }} />}
          {game === 'quicksum' && <Quicksum initialSettings={quicksum} arcade={play && { ...play, settings: quicksum }} />}
          {game === 'wordmix' && <WordMix initialSettings={wordmix} arcade={play && { ...play, settings: wordmix }} />}
          {game === 'missing' && <MissingNumber practice arcade={play && { ...play, settings: undefined }} />}
          {game === 'firstletter' && <FirstLetter arcade={play} focusOnStart />}
          {game === 'picturepick' && <PicturePick arcade={play && { ...play, settings: picturepick }} initialSettings={picturepick}
            rounds={play ? rounds : undefined} focusOnStart />}
          {game === 'multiply' && <ArrayMultiply initialSettings={multiply} arcade={play && { ...play, settings: multiply }} />}
          {game === 'fraction' && <FractionSprint initialLevel={fraction} arcade={play && { ...play, settings: fraction }} />}
        </GameWithRules>
      </>
    );
  }

  const grade = currentPlayer()?.grade;
  const mixed = grade ? mixedRow(grade, lobbyGameIds) : undefined;
  let shelf: ReturnType<typeof mostPlayed> = { personalized: false, games: lobbyGameIds };
  let shelfWarning = mixed?.warning ?? '';
  if (flight.enabled) {
    try {
      shelf = mostPlayed(lobbyGameIds);
    } catch {
      shelfWarning = historyWarning;
    }
  }
  const featured = mixed ? [...(mixed.last ? [mixed.last] : []), ...mixed.suggested] : [];
  const visibleGames = [...featured, ...shelf.games.filter((id) => !featured.includes(id))];
  const filteredGames = visibleGames.filter((id) => matchesFilter(id, gameFilter));
  const difficulty = lobbyDifficulty(game, settings, (id, update) => {
    if (!practiceDraft) return store.saveGame(id, update);
    applyDifficulty(id, update);
    return '';
  });
  function applyDifficulty<K extends keyof DifficultySettings>(id: K, update: (value: GameSettings[K]) => GameSettings[K]) {
    setSettings((previous) => {
      const current: GameSettings = { ...previous, missing: null, firstletter: null };
      return { ...previous, [id]: update(current[id]) };
    });
  }
  const selectedDifficulty = difficulty.find((preset) => preset.selected);
  const modeSummary = mode === 'arcade' ? `Arcade · ${rounds} ${rounds === 1 ? 'round' : 'rounds'}` : 'Practice';
  const setupSummary = <p className="lobby-setup-summary" id="lobby-setup-summary" role="status">
    {difficulty.length > 0 ? `${selectedDifficulty?.hint ?? 'Custom difficulty'} · ${modeSummary}` : modeSummary}
  </p>;
  const preferenceWarning = flight.warning || animatedPreviews.warning || preferredFilter.warning;

  return (
    <section className="training-home" aria-labelledby="training-lobby">
      <div className="training-intro">
        <div className="training-identity">
          <div className="training-brand">
            <img className="training-brand-mark" src="./brand/trainyobrain-mark.svg" width="52" height="52" alt="" />
            <img className="training-brand-wordmark" src="./brand/trainyobrain-wordmark.svg" width="252" height="32" alt="" />
          </div>
          <h2 id="training-lobby" ref={lobbyHeading} tabIndex={-1}>Better, Faster, <span>Smarter</span></h2>
        </div>
        <PlayerBar onChange={loadPlayerSettings} message={playerMessage} />
        <GameSoundToggle />
        <LobbyMenu onSettingsClose={() => {
          reloadPreferredFilter();
          setFlight(loadMostPlayed());
          setAnimatedPreviews(loadAnimatedPreviews());
        }} />
        {entryWarning && <p className="lobby-save-warning" role="status">{entryWarning}</p>}
        {preferenceWarning && <p className="lobby-save-warning" role="status">{preferenceWarning}</p>}
      </div>
      <form className="lobby-form" noValidate onChange={() => setError('')} onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'arcade') {
          const invalidBoard = game === 'bonds' && bondSettingsError(bonds);
          const problem = !validArcadeRounds(rounds) ? 'Choose a whole number of rounds from 1 to 99 in Customize.'
            : invalidBoard ? `${invalidBoard} Open Customize to make that change.` : '';
          if (problem) {
            setError(problem);
            if (problem === error) alert.current?.focus();
            return;
          }
          startArcade();
        }
        prepare();
        setPlayerMessage('');
        setPlaying(true);
      }}>
        <div className="game-hero" data-game={game}>
          <div className="game-hero-preview" aria-hidden="true">
            <HeroArtwork game={game} enabled={animatedPreviews.enabled} />
          </div>
          <div className="game-hero-copy" aria-live="polite" aria-atomic="true">
            <h3 ref={setupHeading} tabIndex={-1}>{gameCatalog[game].name}</h3>
            <p>{games[game].hint}</p>
          </div>
          <GameRules game={game} />
        </div>
        <div className="lobby-controls">
          <fieldset className="game-filter">
            <legend className="visually-hidden">Filter games</legend>
            {gameFilters.map((filter) => <label key={filter}>
              <input type="radio" name="game-filter" checked={gameFilter === filter} onChange={() => {
                setGameFilter(filter);
                if (!matchesFilter(game, filter)) chooseGame(visibleGames.find((id) => matchesFilter(id, filter)) ?? firstGame(filter));
              }} />
              <span>{filter}</span>
            </label>)}
          </fieldset>
          <fieldset className="game-shelf" ref={gamePicker}>
            <legend className="visually-hidden">Choose a game</legend>
            <h3 className="game-shelf-heading">{!mixed && shelf.personalized ? 'Most played' : 'Pick a game'}</h3>
            <div className="game-shelf-tiles">
              {filteredGames.map((id) => {
                const note = mixed?.last === id ? 'Last played' : mixed?.suggested.includes(id) ? 'Suggested' : undefined;
                return (
                  <label key={id} data-game={id}>
                    <input type="radio" name="game" aria-label={gameCatalog[id].name} aria-describedby={note ? `shelf-note-${id}` : undefined}
                      checked={game === id} onChange={() => chooseGame(id)} />
                    <span className="shelf-art">
                      <GameArt game={id} />
                      <span className="shelf-selected" aria-hidden="true">&#10003;</span>
                    </span>
                    <span className="shelf-name">{gameCatalog[id].name}</span>
                    {note && <small id={`shelf-note-${id}`}>{note}</small>}
                  </label>
                );
              })}
            </div>
          </fieldset>
          {shelfWarning && <p className="lobby-save-warning" role="status">{shelfWarning}</p>}
          <div className="lobby-setup">
            <div className="lobby-setup-heading">
              {difficulty.length > 0 ? <h3 id="lobby-difficulty">Difficulty</h3> : setupSummary}
              <button type="button" className="lobby-customize-trigger" ref={customizeTrigger} aria-haspopup="dialog" onClick={() => setCustomizing(true)}>
                <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 20 20"
                  fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M3 5h5m4 0h5M3 10h9m4 0h1M3 15h2m4 0h8M8 3v4m4 1v4m-7 1v4" />
                </svg>
                Customize
              </button>
            </div>
            {difficulty.length > 0 && <>
              <div className="difficulty-choices" role="group" aria-labelledby="lobby-difficulty" aria-describedby="lobby-setup-summary">
                {difficulty.map(({ label, selected, save }, index) => (
                  <label key={label}>
                    <input type="radio" name="difficulty" checked={selected} onChange={() => {
                      const warning = save();
                      setSaveWarning(warning ? `${cannotSave} The change was not applied.` : '');
                      if (!warning && !practiceDraft) reloadSettings(mode);
                    }} />
                    <span>
                      <span className="difficulty-brains" aria-hidden="true">
                        {Array.from({ length: index + 1 }, (_, brain) => (
                          <img key={brain} src="./brand/trainyobrain-mark.svg" width="16" height="16" alt="" />
                        ))}
                      </span>
                      {label}
                    </span>
                  </label>
                ))}
              </div>
              {setupSummary}
            </>}
          </div>
          {error && <p className="lobby-error" role="alert" ref={alert} tabIndex={-1}>{error}</p>}
          <div className="lobby-play-actions">
            <button type="submit" className="primary lobby-play">Let's play</button>
          </div>
          <GameSoundWarning />
          {(saveWarning || settings.warning) && <p className="lobby-save-warning" role="status">{saveWarning || settings.warning}</p>}
        </div>
      </form>
      {customizing && <LobbyCustomize game={game} settings={settings} store={store} onClose={closeCustomize}
        onApply={practiceDraft ? (draft) => setSettings((previous) => ({ ...previous, ...draft })) : undefined} onSaved={(mode) => {
        reloadSettings(mode);
        setSaveWarning('');
        setError('');
      }} />}
    </section>
  );
}
