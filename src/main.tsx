import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { GridSum } from './GridSum.tsx';
import { TrainingHome } from './TrainingHome.tsx';
import { FirstVisitLobby } from './FirstVisit.tsx';
import { ArcadeStats } from './ArcadeStats.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { GameSoundProvider, GameSoundWarning } from './GameSound.tsx';
import { GameWithRules } from './GameRules.tsx';
import { TenFrame } from './TenFrame.tsx';
import { NumberBonds } from './NumberBonds.tsx';
import { Quicksum } from './Quicksum.tsx';
import { WordMix } from './WordMix.tsx';
import { MissingNumber } from './MissingNumber.tsx';
import { FirstLetter } from './FirstLetter.tsx';
import { PicturePick } from './PicturePick.tsx';
import { ArrayMultiply } from './ArrayMultiply.tsx';
import { FractionSprint } from './FractionSprint.tsx';
import { gameCatalog, gameIds, loadArcadeHistory, savedRuns, type GameId } from './arcade-stats.ts';
import { suggestPractice } from './practice-suggestion.ts';
import { playerStorage, statsPlayer } from './players.ts';
import './game.css';
const gameComponents = {
  grid: GridSum,
  frame: TenFrame,
  bonds: NumberBonds,
  quicksum: Quicksum,
  wordmix: WordMix,
  missing: MissingNumber,
  firstletter: FirstLetter,
  picturepick: PicturePick,
  multiply: ArrayMultiply,
  fraction: FractionSprint,
} satisfies Record<GameId, ComponentType>;
const params = new URLSearchParams(location.search);
const exercise = params.get('game');
const showStats = params.get('view') === 'stats';
const showSettings = params.get('view') === 'settings';
const practiceId = params.get('practice');
const practicePlayer = practiceId ? statsPlayer(params.get('player')) : undefined;
const practiceHistory = practicePlayer !== undefined ? loadArcadeHistory(playerStorage(undefined, practicePlayer)) : undefined;
const practiceRun = practiceHistory && (savedRuns(practiceHistory).find(({ id }) => id === practiceId)
  ?? practiceHistory.pendingRuns.find(({ id }) => id === practiceId));
const initialPractice = practiceRun && suggestPractice(practiceRun);
const selected = gameIds.find((id) => gameCatalog[id].slug === exercise);
function goToLobby() {
  window.location.assign(new URL('./', window.location.href).href);
}
function markCurrentGame(id?: string) {
  const nav = document.querySelector<HTMLElement>('.game-nav')!;
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
  nav.querySelector(`a[href="${id ? `?game=${id}` : './'}"]`)?.setAttribute('aria-current', 'page');
}
const gameTitleBase = document.getElementById('standalone-header') ? 'TrainYoBrain' : document.title;
if (showStats || showSettings) {
  document.title = `${showStats ? (params.get('audience') === 'grownups' ? 'Grown-up stats' : 'My progress') : 'Settings'} · ${gameTitleBase}`;
  document.querySelector('.game-nav [aria-current]')?.removeAttribute('aria-current');
} else if (selected) {
  const { name, slug } = gameCatalog[selected];
  document.querySelector('h1')!.textContent = `TrainYoBrain · ${name}`;
  document.title = `${name} · ${gameTitleBase}`;
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', `${name} · TrainYoBrain`);
  markCurrentGame(slug);
} else if (exercise === 'arcade') {
  document.title = gameTitleBase;
}
const Game = selected && gameComponents[selected];
createRoot(document.getElementById('play')!).render(
  showStats ? <ArcadeStats initialGame={selected} initialRunId={params.get('run')} /> : (
    <GameSoundProvider>
      {showSettings ? <SettingsPage /> : selected && Game ? (
        <>
          <GameSoundWarning />
          <GameWithRules game={selected} onQuit={goToLobby}><Game /></GameWithRules>
        </>
      ) : practiceId ? <TrainingHome onActiveGame={markCurrentGame} initialPractice={initialPractice} initialMode="regular" focusLobby
        entryWarning={initialPractice ? undefined : 'The suggested practice run is no longer available for this player.'} />
        : exercise === 'arcade' ? <TrainingHome onActiveGame={markCurrentGame} initialMode="arcade" />
        : <FirstVisitLobby onActiveGame={markCurrentGame} />}
    </GameSoundProvider>
  ),
);
