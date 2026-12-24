import { createRoot } from 'react-dom/client';
import { GridSum } from './GridSum.tsx';
import { TrainingHome } from './TrainingHome.tsx';
import { ArcadeStats } from './ArcadeStats.tsx';
import { GameSoundProvider, GameSoundWarning } from './GameSound.tsx';
import { GameWithRules } from './GameRules.tsx';
import { TenFrame } from './TenFrame.tsx';
import { NumberBonds } from './NumberBonds.tsx';
import { Quicksum } from './Quicksum.tsx';
import { WordMix } from './WordMix.tsx';
import './game.css';
const params = new URLSearchParams(location.search);
const exercise = params.get('game');
const showStats = params.get('view') === 'stats';
const selected = ([
  { id: 'grid-sum', game: 'grid', name: 'GridSum', Game: GridSum },
  { id: 'ten-frame', game: 'frame', name: 'Ten Frame', Game: TenFrame },
  { id: 'number-bonds', game: 'bonds', name: 'Number Bonds', Game: NumberBonds },
  { id: 'quicksum', game: 'quicksum', name: 'Quicksum', Game: Quicksum },
  { id: 'wordmix', game: 'wordmix', name: 'WordMix', Game: WordMix },
] as const).find(({ id }) => id === exercise);
function markCurrentGame(id?: string) {
  const nav = document.querySelector<HTMLElement>('.game-nav')!;
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
  nav.querySelector(`a[href="${id ? `?game=${id}` : './'}"]`)?.setAttribute('aria-current', 'page');
}
if (showStats) {
  document.title = `Arcade Stats · ${document.title}`;
  document.querySelector('.game-nav [aria-current]')?.removeAttribute('aria-current');
} else if (selected) {
  document.querySelector('h1')!.textContent = `TrainYoBrain · ${selected.name}`;
  document.title = `${selected.name} · ${document.title}`;
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', `${selected.name} · TrainYoBrain`);
  markCurrentGame(selected.id);
}
const Game = selected?.Game;
createRoot(document.getElementById('play')!).render(
  showStats ? <ArcadeStats /> : (
    <GameSoundProvider>
      {selected && Game ? (
        <>
          <GameSoundWarning />
          <GameWithRules game={selected.game}><Game /></GameWithRules>
        </>
      ) : <TrainingHome onActiveGame={markCurrentGame} />}
    </GameSoundProvider>
  ),
);
