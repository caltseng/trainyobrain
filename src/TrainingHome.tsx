import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ArcadeCelebration } from './ArcadeCelebration.tsx';
import { ArrayMultiply } from './ArrayMultiply.tsx';
import { arrayArcadeCategory } from './array-multiply.ts';
import { ArrayMultiplySettings, BondSettings, FrameSettings, GridSettings, QuicksumSettings, WordMixSettings } from './GameSettings.tsx';
import { GameSoundToggle, GameSoundWarning, useGameSound } from './GameSound.tsx';
import { GameplayPicture, GameRules, GameWithRules } from './GameRules.tsx';
import { gradeSuggestions } from './grades.ts';
import { GridSum } from './GridSum.tsx';
import { LobbyMenu } from './LobbyMenu.tsx';
import { flightWarning, historyWarning, mixedRow, mostPlayed, playSession, readMostPlayedFlight, saveMostPlayedFlight } from './most-played.ts';
import { NumberBonds } from './NumberBonds.tsx';
import { Quicksum } from './Quicksum.tsx';
import { NumberOptions } from './NumberOptions.tsx';
import { TenFrame } from './TenFrame.tsx';
import { WordMix } from './WordMix.tsx';
import { MissingNumber } from './MissingNumber.tsx';
import { missingNumberCategory } from './missing-number.ts';
import { FirstLetter } from './FirstLetter.tsx';
import { firstLetterCategory } from './first-letter.ts';
import { nextArcadeCelebration, validArcadeRounds, type ArcadeCelebrationVariant } from './arcade.ts';
import { averageTime, gameCatalog, gameIds, saveArcadeRun, type GameId } from './arcade-stats.ts';
import { bondSettingsError } from './number-bonds.ts';
import { mergeEditedSettings, playerSettings, type PlayMode } from './player-settings.ts';
import { largestMaximum, validQuicksumMaximum } from './quicksum.ts';
import { cannotSave } from './storage-warnings.ts';
import { advanceDelay, secondsLabel } from './timing.ts';
import { PlayerBadge, PlayerBar, PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer, newId, playerStorage } from './players.ts';

const games = {
  grid: { tiles: ['7', '2', '5', '3', '8', '1', '9', '4', '6'], hint: 'Find 10s to lock in' },
  frame: { tiles: ['1', '1', '1', '1', '1', '1', '1', '0', '0', '0'], hint: 'Count dots or fill the frame' },
  bonds: { tiles: ['3', '2', '5'], hint: 'Find three numbers that fit' },
  quicksum: { tiles: ['1', '+', '4', '?'], hint: 'Add fast, pick the total' },
  wordmix: { tiles: ['X', 'M', 'I'], hint: 'Use the clue to make a word' },
  missing: { tiles: ['3', '?', '5'], hint: 'Find the missing number' },
  firstletter: { tiles: ['A', 'B', 'C'], hint: 'Match a picture to its first letter' },
  multiply: { tiles: ['', '', '', '', '', ''], hint: 'Match the dots to a multiplication' },
};
const roundsError = 'Enter a whole number of rounds from 1 to 99.';
const lobbyGameIds: GameId[] = ['quicksum', ...gameIds.filter((id) => id !== 'quicksum')];
const phoneQuery = '(max-width: 720px)';

function firstGame() {
  const grade = currentPlayer()?.grade;
  return grade ? gradeSuggestions[grade].find((id) => lobbyGameIds.includes(id)) ?? lobbyGameIds[0] : lobbyGameIds[0];
}

function subscribeToPickerWidth(onChange: () => void) {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function compactLimit() {
  return window.matchMedia(phoneQuery).matches ? 4 : 5;
}

function loadFlight() {
  if (currentPlayer()?.grade) return { enabled: false, warning: '' };
  try {
    return { enabled: readMostPlayedFlight(), warning: '' };
  } catch {
    return { enabled: false, warning: flightWarning };
  }
}

function loadSettings() {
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
    multiply: multiply.value,
    warning: saved.warning || grid.warning || frame.warning || bonds.warning || multiply.warning,
  };
}

function GameArt({ game }: { game: GameId }) {
  return (
    <span className="game-art" aria-hidden="true">
      {games[game].tiles.map((tile, index) => (
        <span key={index} data-filled={game === 'frame' ? tile === '1' : undefined}>
          {game !== 'frame' && tile}
        </span>
      ))}
    </span>
  );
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

export function TrainingHome({ onActiveGame, initialMode, focusLobby, entryWarning }: {
  onActiveGame: (id?: string) => void;
  initialMode?: PlayMode;
  focusLobby?: boolean;
  entryWarning?: string;
}) {
  const { prepare, cancel, release, reset } = useGameSound();
  const [game, setGame] = useState(firstGame);
  const [settings, setSettings] = useState(() => {
    const saved = loadSettings();
    return initialMode ? { ...saved, mode: initialMode } : saved;
  });
  const { store, mode, grid, frame, bonds, quicksum, wordmix, multiply } = settings;
  const settingsPlayer = useRef(currentPlayer()?.id);
  const settingsGrade = useRef(currentPlayer()?.grade);
  const bondDraftBase = useRef(bonds);
  const quicksumDraftBase = useRef(quicksum);
  const [playing, setPlaying] = useState(false);
  const [flight, setFlight] = useState(loadFlight);
  const [expanded, setExpanded] = useState(false);
  const limit = useSyncExternalStore(subscribeToPickerWidth, compactLimit);
  const canExpand = lobbyGameIds.length > limit;
  const showAll = canExpand && expanded;
  const rounds = settings.rounds[game];
  const hasGameSettings = game !== 'missing' && game !== 'firstletter';
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [playerMessage, setPlayerMessage] = useState('');
  const [completed, setCompleted] = useState<number | null>(null);
  const [result, setResult] = useState<{ average: number; best: boolean; warning: string } | null>(null);
  const run = useRef<{
    category: string;
    times: number[];
    player: ReturnType<typeof currentPlayer>;
    storage: ReturnType<typeof playerStorage>;
    record: ReturnType<typeof playSession>;
  } | null>(null);
  const [summaryCelebration, setSummaryCelebration] = useState<ArcadeCelebrationVariant | 'best' | null>(null);
  const [summaryDue, setSummaryDue] = useState(false);
  const [paused, setPaused] = useState(false);
  const [handoffGame, setHandoffGame] = useState<GameId | null>(null);
  const summary = useRef<HTMLHeadingElement>(null);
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
    if (!paused && summaryDue && result && !summaryCelebration) setSummaryCelebration(result.best ? 'best' : nextArcadeCelebration());
  }, [paused, summaryDue, result, summaryCelebration]);

  useLayoutEffect(() => {
    if (summaryCelebration && result) summary.current?.focus();
    else if (handoffGame) handoffHeading.current?.focus();
    else if (!playing && returnFocus.current) {
      if (returnFocus.current === 'setup') setupHeading.current?.focus();
      else {
        const picker = gamePicker.current;
        const expansion = picker?.querySelector<HTMLButtonElement>('.game-shelf-header button');
        (picker?.querySelector<HTMLInputElement>('input:checked') ?? expansion ?? picker?.querySelector('input'))?.focus();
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
        saveArcadeRun({ id, date, category: current.category, times: current.times }, current.storage),
        current.record(date),
      ]).then(([saved, warning]) => {
        document.removeEventListener('click', deferLink);
        window.removeEventListener('beforeunload', warnBeforeLeaving);
        setResult({ average, best: saved.best, warning: [saved.warning, warning].filter(Boolean).join(' ') });
        if (destination && !saved.warning) window.location.assign(destination);
      });
    }
    setCompleted(current.times.length);
  }

  function chooseGame(id: GameId) {
    setGame(id);
    setError('');
  }

  function loadPlayerSettings() {
    reset();
    setFlight(loadFlight());
    const player = currentPlayer();
    const samePlayer = settingsPlayer.current === player?.id;
    const gradeChanged = samePlayer && settingsGrade.current !== player?.grade;
    setExpanded(gradeChanged && !player?.grade);
    if (!samePlayer && player?.grade) setGame(firstGame());
    else if (gradeChanged && player?.grade) {
      const featured = mixedRow(player.grade, lobbyGameIds);
      if (featured.last !== game && !featured.suggested.includes(game)) {
        setGame(featured.last ?? featured.suggested[0] ?? firstGame());
      }
    }
    reloadSettings(samePlayer ? mode : undefined);
    setSaveWarning('');
    setError('');
  }

  function reloadSettings(visitMode?: PlayMode) {
    const next = loadSettings();
    settingsPlayer.current = currentPlayer()?.id;
    settingsGrade.current = currentPlayer()?.grade;
    bondDraftBase.current = next.bonds;
    quicksumDraftBase.current = next.quicksum;
    setSettings({ ...next, mode: visitMode ?? next.mode });
  }

  function backToLobby(reload = true) {
    release();
    if (reload) reloadSettings(mode);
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
    chooseGame(game ?? firstGame());
    if (game) {
      setExpanded(true);
      returnFocus.current = 'setup';
    }
    setHandoffGame(null);
  }

  function settingsError() {
    if (game === 'bonds') return bondSettingsError(bonds);
    if (game === 'quicksum' && !validQuicksumMaximum(quicksum.maximum)) {
      return `${gameCatalog[game].name}: enter a whole-number maximum from 1 to ${largestMaximum} in Settings.`;
    }
    return '';
  }

  function changeMode(mode: PlayMode) {
    saveEdit(store.saveMode(mode), { ...settings, mode });
  }

  function saveEdit(warning: string, next: typeof settings, rejected = settings) {
    setSettings(warning ? rejected : next);
    setSaveWarning(warning ? `${cannotSave} The change was not applied.` : '');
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
      multiply: arrayArcadeCategory(multiply),
    };
    const storage = playerStorage();
    run.current = { category: categories[game], times: [], player: currentPlayer(), storage, record: playSession(game, storage) };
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
        {result.warning && <p role="status">{result.warning}</p>}
        <GameSoundWarning />
        <div className="arcade-summary-actions">
          <button type="button" className="primary" onClick={() => {
            startArcade();
            setSummaryCelebration(null);
            setSummaryDue(false);
            setResult(null);
          }}>Play again</button>
          <button type="button" onClick={() => backToLobby()}>Pick another game</button>
          <a className="stats-link" href="?view=stats">Stats</a>
          <GameSoundToggle />
        </div>
        <div className="switch-player">
          <PlayerBar switchPlayer onChange={switchAfterArcade} />
        </div>
      </section>
    );
  }

  if (playing) {
    const play = completed !== null ? { finished, onComplete } : undefined;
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
          {game === 'multiply' && <ArrayMultiply initialSettings={multiply} arcade={play && { ...play, settings: multiply }} />}
        </GameWithRules>
      </>
    );
  }

  const grade = currentPlayer()?.grade;
  const mixed = grade ? mixedRow(grade, lobbyGameIds) : undefined;
  let shelf: ReturnType<typeof mostPlayed> = { personalized: false, games: lobbyGameIds };
  let shelfWarning = mixed?.warning ?? '';
  if (!mixed && flight.enabled) {
    try {
      shelf = mostPlayed(lobbyGameIds);
    } catch {
      shelfWarning = historyWarning;
    }
  }
  const visibleGames = showAll ? lobbyGameIds : shelf.games.slice(0, limit);
  const tile = (id: GameId, name = 'game') => (
    <label key={id} data-game={id}>
      <input type="radio" name={name} checked={game === id} onChange={() => chooseGame(id)} />
      <span className="shelf-art">
        <GameArt game={id} />
        <span className="shelf-selected" aria-hidden="true">&#10003;</span>
      </span>
      {gameCatalog[id].name}
    </label>
  );

  return (
    <section className="training-home" aria-labelledby="training-lobby">
      <div className="training-intro">
        <div className="training-brand">
          <img className="training-brand-mark" src="./brand/trainyobrain-mark.svg" width="52" height="52" alt="" />
          <img className="training-brand-wordmark" src="./brand/trainyobrain-wordmark.svg" width="252" height="32" alt="" />
          <LobbyMenu mostPlayed={grade ? undefined : flight.enabled} onMostPlayedChange={changeFlight} />
        </div>
        <h2 id="training-lobby" ref={lobbyHeading} tabIndex={-1}>Small games. <span>Big play.</span></h2>
        <PlayerBar onChange={loadPlayerSettings} message={playerMessage} />
        {entryWarning && <p className="lobby-save-warning" role="status">{entryWarning}</p>}
        {flight.warning && <p className="lobby-save-warning" role="status">{flight.warning}</p>}
      </div>
      <form className="lobby-form" noValidate onChange={() => setError('')} onSubmit={(event) => {
        event.preventDefault();
        const problem = mode === 'arcade' && !validArcadeRounds(rounds)
          ? roundsError
          : settingsError();
        if (problem) {
          setError(problem);
          if (problem === error) alert.current?.focus();
          return;
        }
        if (mode === 'arcade') startArcade();
        prepare();
        setPlayerMessage('');
        setPlaying(true);
      }}>
        <div className="game-hero" data-game={game}>
          <div className="game-hero-preview" aria-hidden="true">
            <GameplayPicture key={game} game={game} playing decorative />
          </div>
          <div className="game-hero-copy" aria-live="polite" aria-atomic="true">
            <h3 ref={setupHeading} tabIndex={-1}>{gameCatalog[game].name}</h3>
            <p>{games[game].hint}</p>
          </div>
          <GameRules game={game} />
        </div>
        <div className="lobby-controls">
          <fieldset className={`game-shelf${showAll ? '' : ' game-shelf-compact'}`} ref={gamePicker}>
            <legend className="visually-hidden">Choose a game</legend>
            {mixed && <div className="game-shelf-mixed" data-has-last={Boolean(mixed.last)}>
              {mixed.last && <>
                <h3 className="game-shelf-last">Last played</h3>
                {tile(mixed.last, 'featured-game')}
              </>}
              <h3 className="game-shelf-suggested">Suggested</h3>
              {mixed.suggested.map((id) => tile(id, 'featured-game'))}
            </div>}
            <div className="game-shelf-header">
              {(!mixed || showAll) && <h3>{showAll ? 'All games' : shelf.personalized ? 'Most played' : 'Pick a game'}</h3>}
              {canExpand && <button type="button" aria-expanded={showAll} aria-controls="game-shelf-tiles"
                onClick={() => setExpanded(!showAll)}>{showAll ? 'Show less' : 'See all'}</button>}
            </div>
            <div className="game-shelf-tiles" id="game-shelf-tiles" hidden={Boolean(mixed && !showAll)}>
              {(!mixed || showAll) && visibleGames.map((id) => tile(id))}
            </div>
          </fieldset>
          {shelfWarning && <p className="lobby-save-warning" role="status">{shelfWarning}</p>}
          <fieldset className="mode-picker">
            <legend className="visually-hidden">Play mode</legend>
            <label><input type="radio" name="mode" checked={mode === 'regular'} onChange={() => changeMode('regular')} /><span>Practice</span></label>
            <label><input type="radio" name="mode" checked={mode === 'arcade'} onChange={() => changeMode('arcade')} /><span>Arcade</span></label>
          </fieldset>
          {(mode === 'arcade' || hasGameSettings) && <div className="lobby-options card">
            {mode === 'arcade' && <label className="lobby-rounds">
              <span>Rounds</span>
              <select value={rounds} onChange={(event) => {
                const count = Number(event.target.value);
                saveEdit(store.saveRounds(game, count), { ...settings, rounds: { ...settings.rounds, [game]: count } });
              }}>
                <NumberOptions min={1} max={99} />
              </select>
            </label>}
            {hasGameSettings && <details className="lobby-settings">
              <summary><span aria-hidden="true">&#9881;</span> Settings</summary>
              <fieldset className="settings">
                <legend className="visually-hidden">{gameCatalog[game].name} settings</legend>
                {game === 'grid' && <GridSettings value={grid} onChange={(changes) => {
                  const warning = store.saveGame('grid', (latest) => ({ ...latest, ...changes }));
                  saveEdit(warning, { ...settings, grid: store.read().game('grid').value });
                }} />}
                {game === 'frame' && <FrameSettings value={frame} onChange={(changes) => {
                  const warning = store.saveGame('frame', (latest) => ({ ...latest, ...changes }));
                  saveEdit(warning, { ...settings, frame: store.read().game('frame').value });
                }} />}
                {game === 'bonds' && <BondSettings value={bonds} onChange={(bonds) => {
                  if (bondSettingsError(bonds)) {
                    setSettings({ ...settings, bonds });
                    return;
                  }
                  const previous = bondDraftBase.current;
                  const warning = store.saveGame('bonds', (latest) => mergeEditedSettings(latest, previous, bonds));
                  if (!warning) bondDraftBase.current = store.read().game('bonds').value;
                  saveEdit(warning, { ...settings, bonds: bondDraftBase.current }, { ...settings, bonds: previous });
                }} />}
                {game === 'quicksum' && <QuicksumSettings value={quicksum} onChange={(quicksum) => {
                  if (!validQuicksumMaximum(quicksum.maximum)) {
                    setSettings({ ...settings, quicksum });
                    return;
                  }
                  const previous = quicksumDraftBase.current;
                  const warning = store.saveGame('quicksum', (latest) => mergeEditedSettings(latest, previous, quicksum));
                  if (!warning) quicksumDraftBase.current = store.read().game('quicksum').value;
                  saveEdit(warning, { ...settings, quicksum: quicksumDraftBase.current }, { ...settings, quicksum: previous });
                }} />}
                {game === 'wordmix' && <WordMixSettings value={wordmix} onChange={(wordmix) => {
                  saveEdit(store.saveGame('wordmix', () => wordmix), { ...settings, wordmix });
                }} />}
                {game === 'multiply' && <ArrayMultiplySettings value={multiply} onChange={(changes) => {
                  const warning = store.saveGame('multiply', (latest) => ({ ...latest, ...changes }));
                  saveEdit(warning, { ...settings, multiply: store.read().game('multiply').value });
                }} />}
              </fieldset>
            </details>}
          </div>}
          {error && <p className="lobby-error" role="alert" ref={alert} tabIndex={-1}>{error}</p>}
          <div className="lobby-play-actions">
            <span className="lobby-play-game">{gameCatalog[game].name}</span>
            <button type="submit" className="primary lobby-play">Let's play</button>
            <GameSoundToggle />
          </div>
          <GameSoundWarning />
          {(saveWarning || settings.warning) && <p className="lobby-save-warning" role="status">{saveWarning || settings.warning}</p>}
        </div>
      </form>
    </section>
  );
}
