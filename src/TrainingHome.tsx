import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { BondSettings, FrameSettings, GridSettings, QuicksumSettings } from './GameSettings.tsx';
import { NumberBonds } from './NumberBonds.tsx';
import { Quicksum } from './Quicksum.tsx';
import { TenFrame } from './TenFrame.tsx';
import { defaultArcadeRounds, validArcadeRounds, type ArcadePlay } from './arcade.ts';
import { bondSettingsError, readBondProfile, saveBondProfile } from './number-bonds.ts';
import { readProfile, saveProfile, type Preferences } from './profile.ts';
import { defaultQuicksumSettings } from './quicksum.ts';
import { readFrameProfile, saveFrameProfile } from './ten-frame.ts';
import { secondsLabel } from './timing.ts';

const games = {
  grid: { name: 'GridSum', tiles: ['2', '8', '4', '6'], hint: 'Find 10s to lock in' },
  frame: { name: 'Ten Frame', tiles: ['●', '●', '●', '○'], hint: 'Count dots or fill the frame' },
  bonds: { name: 'Number Bonds', tiles: ['3', '+', '2', '='], hint: 'Find three numbers that fit' },
  quicksum: { name: 'Quicksum', tiles: ['1', '+', '4', '?'], hint: 'Add fast, pick the total' },
};
type GameId = keyof typeof games;
const gameIds: GameId[] = ['grid', 'frame', 'bonds', 'quicksum'];

export function TrainingHome({ GridSum, startInArcade }: {
  GridSum: ComponentType<{ arcade?: ArcadePlay<Preferences>; initialSettings?: Preferences }>;
  startInArcade: boolean;
}) {
  const [game, setGame] = useState<GameId>('grid');
  const [mode, setMode] = useState(startInArcade ? 'arcade' : 'regular');
  const [playing, setPlaying] = useState(false);
  const [rounds, setRounds] = useState(defaultArcadeRounds);
  const [grid, setGrid] = useState(() => readProfile().preferences);
  const [frame, setFrame] = useState(readFrameProfile);
  const [bonds, setBonds] = useState(() => readBondProfile().settings);
  const [quicksum, setQuicksum] = useState(defaultQuicksumSettings);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const summary = useRef<HTMLHeadingElement>(null);
  const gamePicker = useRef<HTMLFieldSetElement>(null);
  const replaying = useRef(false);
  const carousel = useRef<HTMLDivElement>(null);
  const finished = progress !== null && progress.completed === rounds;

  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => setShowSummary(true), 900);
    return () => window.clearTimeout(timer);
  }, [finished]);

  useLayoutEffect(() => {
    if (showSummary) summary.current?.focus();
    else if (!playing && replaying.current) {
      const screen = carousel.current;
      if (screen) screen.scrollLeft = gameIds.indexOf(game) * screen.clientWidth;
      gamePicker.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
      replaying.current = false;
    }
  }, [showSummary, playing, game]);

  function onComplete(milliseconds: number) {
    setProgress((current) => current && current.completed < rounds
      ? { completed: current.completed + 1, total: current.total + milliseconds }
      : current);
  }

  function chooseGame(id: GameId) {
    const screen = carousel.current;
    if (screen) screen.scrollLeft = gameIds.indexOf(id) * screen.clientWidth;
    setGame(id);
    setError('');
  }

  function stepGame(step: number) {
    chooseGame(gameIds[(gameIds.indexOf(game) + step + gameIds.length) % gameIds.length]);
  }

  function saveRegularSettings() {
    switch (game) {
      case 'grid': return saveProfile(grid, readProfile().records);
      case 'frame': return saveFrameProfile({ size: frame.size, mode: frame.mode, best: readFrameProfile().best });
      case 'bonds': return saveBondProfile({ settings: bonds, best: readBondProfile().best });
      case 'quicksum': return true;
    }
  }

  if (showSummary && progress) {
    return (
      <section className="card arcade-panel" aria-labelledby="arcade-summary">
        <h2 id="arcade-summary" ref={summary} tabIndex={-1}>Arcade complete!</h2>
        <p>{games[game].name}: {progress.completed} {progress.completed === 1 ? 'round' : 'rounds'} completed</p>
        <p>Average time per question: <strong>{secondsLabel(progress.total / progress.completed)}</strong></p>
        <button type="button" className="primary" onClick={() => {
          replaying.current = true;
          setShowSummary(false);
          setProgress(null);
          setPlaying(false);
        }}>Play again</button>
      </section>
    );
  }

  if (playing) {
    const play = progress ? { finished, onComplete } : undefined;
    return (
      <>
        {saveWarning && <p className="lobby-save-warning" role="status">{saveWarning}</p>}
        {progress && <p className="arcade-progress" role="status">{progress.completed} of {rounds} rounds completed</p>}
        {game === 'grid' && <GridSum initialSettings={grid} arcade={play && { ...play, settings: grid }} />}
        {game === 'frame' && <TenFrame initialSettings={frame} arcade={play && { ...play, settings: frame }} />}
        {game === 'bonds' && <NumberBonds initialSettings={bonds} arcade={play && { ...play, settings: bonds }} />}
        {game === 'quicksum' && <Quicksum initialSettings={quicksum} arcade={play && { ...play, settings: quicksum }} />}
      </>
    );
  }

  return (
    <section className="training-home" aria-labelledby="training-lobby">
      <header className="lobby-marquee">
        <span className="marquee-lights" aria-hidden="true" />
        <h2 id="training-lobby">Training Lobby</h2>
        <span className="marquee-lights" aria-hidden="true" />
      </header>
      <form className="lobby-console" onChange={() => setError('')} onSubmit={(event) => {
        event.preventDefault();
        const problem = mode === 'arcade' && !validArcadeRounds(rounds)
          ? 'Enter a positive whole number of rounds.'
          : game === 'bonds' ? bondSettingsError(bonds) : '';
        if (problem) {
          setError(problem);
          return;
        }
        if (mode === 'arcade') setProgress({ completed: 0, total: 0 });
        else if (!saveRegularSettings()) setSaveWarning('This browser cannot save your progress.');
        setPlaying(true);
      }}>
        <fieldset className="game-picker" ref={gamePicker}>
          <legend>Choose a game</legend>
          <div className="game-cabinet" data-cabinet={game}>
            <div className="cabinet-screen" ref={carousel} tabIndex={-1} aria-hidden="true" onScroll={(event) => {
              const { scrollLeft, clientWidth } = event.currentTarget;
              const next = gameIds[Math.round(scrollLeft / clientWidth)];
              if (next && next !== game) {
                setGame(next);
                setError('');
              }
            }}>
              {gameIds.map((id) => (
                <div className="cabinet-slide" data-game={id} key={id}>
                  {games[id].tiles.map((tile, index) => <span key={index}>{tile}</span>)}
                </div>
              ))}
            </div>
            <div className="cabinet-controls">
              <button type="button" onClick={() => stepGame(-1)} aria-label="Previous game">‹</button>
              <div aria-live="polite">
                <strong>{games[game].name}</strong>
                <small>{games[game].hint}</small>
              </div>
              <button type="button" onClick={() => stepGame(1)} aria-label="Next game">›</button>
            </div>
          </div>
          <div className="game-stations">
            {gameIds.map((id) => (
              <label key={id}>
                <input type="radio" name="game" checked={game === id} onChange={() => chooseGame(id)} />
                {games[id].name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="card lobby-settings settings">
          <fieldset className="mode-picker">
            <legend>Play mode</legend>
            <label><input type="radio" name="mode" checked={mode === 'regular'} onChange={() => setMode('regular')} /> Regular</label>
            <label><input type="radio" name="mode" checked={mode === 'arcade'} onChange={() => setMode('arcade')} /> Arcade</label>
          </fieldset>
          {mode === 'arcade' && <label>
            Rounds
            <input type="number" min={1} step={1} required value={Number.isNaN(rounds) ? '' : rounds}
              onChange={(event) => setRounds(event.target.valueAsNumber)} />
          </label>}
          <fieldset className="settings">
            <legend>{games[game].name} settings</legend>
            {game === 'grid' && <GridSettings value={grid} onChange={(changes) => setGrid({ ...grid, ...changes })} />}
            {game === 'frame' && <FrameSettings value={frame} onChange={(changes) => setFrame({ ...frame, ...changes })} />}
            {game === 'bonds' && <BondSettings value={bonds} onChange={setBonds} />}
            {game === 'quicksum' && <QuicksumSettings value={quicksum} onChange={setQuicksum} />}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary">{mode === 'arcade' ? 'Start arcade' : 'Start game'}</button>
        </div>
      </form>
    </section>
  );
}
