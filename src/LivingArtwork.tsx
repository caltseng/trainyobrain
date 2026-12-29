import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameId } from './arcade-stats.ts';
import { Board } from './Board.tsx';
import { FractionNotation } from './FractionNotation.tsx';
import { createGame, groupTotal, selectTile } from './game.ts';
import { petalStyles } from './number-bonds.ts';

const beats = {
  grid: [850, 1750, 2020],
  quicksum: [1400, 1650],
  frame: [1400, 1650],
  bonds: [750, 1500, 2250, 2500],
  wordmix: [750, 1000, 1500, 1750, 2250, 2500],
  missing: [1400, 1650],
  firstletter: [1400, 1650],
  picturepick: [1400, 1650],
  multiply: [750, 1000, 1500, 1750, 2250, 2500],
  fraction: [1400, 1650],
} satisfies Record<GameId, number[]>;
const duration = 4800;

function Choices<T extends number | string>({ values, pressed, correct, className = '' }: {
  values: readonly T[];
  pressed?: T;
  correct?: T;
  className?: string;
}) {
  return <div className={`frame-choices ${className}`} data-count={values.length}>
    {values.map((value) => <button key={value} type="button" data-preview-tap={pressed === value}
      disabled={correct !== undefined} data-correct={correct === value}>{value}</button>)}
  </div>;
}

function Feedback({ children }: { children?: ReactNode }) {
  return <div className="frame-feedback"><strong>{children}</strong></div>;
}

const grid = createGame([7, 2, 5, 3, 8, 1, 9, 4, 6], 10);
const firstTile = selectTile(grid, 0);
const lockedGrid = selectTile(firstTile, 3);

function GridPreview({ step }: { step: number }) {
  const board = useRef<HTMLDivElement>(null);
  const group = lockedGrid.groups[0];
  // Show the second tap before the real selection result replaces both tiles with the locked group.
  const game = step === 0 ? grid : step === 1 ? firstTile : step === 2 ? { ...firstTile, selected: [0, 3] } : lockedGrid;
  return <>
    <Feedback>{step === 0 ? 'Lock in 10s' : step === 1 ? '7' : step === 2 ? '7 + 3' : `Made ${groupTotal(group)}!`}</Feedback>
    <Board game={game} size={3} hint={[]} latest={step === 3 ? group : []} boardRef={board} onSelect={() => {}} />
  </>;
}

const wordTiles = ['X', 'M', 'I'];
const wordOrder = [1, 2, 0];
const bondTiles = [3, 9, 2, 10, 5];
const bondOrder = [0, 2, 4];
const bondFlower = petalStyles(bondTiles.length);

function Scene({ game, step }: { game: GameId; step: number }) {
  const solved = step >= 2;
  switch (game) {
    case 'fraction':
      return <>
        <div className="fraction-expression">
          <FractionNotation value={{ numerator: 1, denominator: 4 }} />
          +
          <FractionNotation value={{ numerator: 2, denominator: 4 }} />
        </div>
        <div className="frame-choices fraction-choices">
          {[2, 3, 1, 4].map((numerator) => <button key={numerator} type="button"
            data-preview-tap={step === 1 && numerator === 3} data-correct={solved && numerator === 3}>
            <FractionNotation value={{ numerator, denominator: 4 }} />
          </button>)}
        </div>
        <Feedback>{solved && 'Correct!'}</Feedback>
      </>;
    case 'grid':
      return <GridPreview step={step} />;
    case 'quicksum':
      return <>
        <div className="equation quicksum-problem" data-size="default"><strong>1 + 4</strong></div>
        <Choices className="quicksum-choices" values={[3, 4, 5, 6]} pressed={step === 1 ? 5 : undefined}
          correct={solved ? 5 : undefined} />
        <Feedback>{solved && 'Correct!'}</Feedback>
      </>;
    case 'frame':
      return <>
        <div className="dot-frame">
          {Array.from({ length: 10 }, (_, i) => <div className="frame-cell" key={i}>
            {i < 7 ? <span className="frame-dot" /> : solved && <span className="frame-dot missing" />}
          </div>)}
        </div>
        <Choices values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} pressed={step === 1 ? 7 : undefined}
          correct={solved ? 7 : undefined} />
        <Feedback>{solved && '7 + 3 = 10'}</Feedback>
      </>;
    case 'bonds': {
      const done = step >= 4;
      return <>
        <div className="board bond-board petal-board" style={bondFlower.board as CSSProperties}>
          <span className="flower-center" />
          {bondTiles.map((value, i) => <button className="tile" key={value} type="button"
            data-preview-tap={step > 0 && step <= 3 && bondOrder[step - 1] === i}
            aria-pressed={bondOrder.slice(0, step).includes(i)} disabled={done} style={bondFlower.tile(i)}>
            <span>{value}</span>
          </button>)}
        </div>
        <Feedback>{done ? '2 + 3 = 5' : `${step} of 3 selected`}</Feedback>
      </>;
    }
    case 'wordmix': {
      const picked = wordOrder.slice(0, Math.floor(step / 2));
      const done = picked.length === wordOrder.length;
      return <>
        <div className="wordmix-answer" data-solved={done}>
          <div className="wordmix-slots" style={{ '--wordmix-slot-count': wordTiles.length } as CSSProperties}>
            {wordTiles.map((letter, slot) => <span key={letter}>{wordTiles[picked[slot]]}</span>)}
          </div>
        </div>
        <div className="wordmix-tiles">
          {wordTiles.map((letter, i) => <button type="button" className="tile" data-picked={picked.includes(i)}
            data-preview-tap={step % 2 === 1 && wordOrder[picked.length] === i} key={letter}>{letter}</button>)}
        </div>
        <Feedback>{done && 'Correct!'}</Feedback>
      </>;
    }
    case 'missing':
      return <>
        <div className="missing-tiles"><span>3</span><span data-blank={!solved}>{solved && 4}</span><span>5</span></div>
        <Choices className="missing-choices" values={[2, 4, 6]} pressed={step === 1 ? 4 : undefined}
          correct={solved ? 4 : undefined} />
        <Feedback>{solved && 'Nice! 3, 4, 5.'}</Feedback>
      </>;
    case 'firstletter':
      return <>
        <div className="first-letter-picture"><img src="./first-letter/cat.svg" alt="" width="160" height="160" /></div>
        <Choices className="first-letter-choices" values={['C', 'K', 'T']} pressed={step === 1 ? 'C' : undefined}
          correct={solved ? 'C' : undefined} />
        <Feedback>{solved && 'Correct!'}</Feedback>
      </>;
    case 'picturepick':
      return <>
        <div className="first-letter-picture"><img src="./first-letter/cat.svg" alt="" width="160" height="160" /></div>
        <Choices className="picture-pick-choices" values={['cat', 'frog', 'horse', 'crab']} pressed={step === 1 ? 'cat' : undefined}
          correct={solved ? 'cat' : undefined} />
        <Feedback>{solved && 'Correct!'}</Feedback>
      </>;
    case 'multiply': {
      const filled = Math.floor(step / 2);
      const done = filled >= 3;
      return <>
        <div className="array-board">
          <ul className="array-rows">{[0, 1].map((row) => <li key={row}>
            <ul className="array-row">{[0, 1, 2].map((column) => <li key={column} className="array-dot" />)}</ul>
          </li>)}</ul>
        </div>
        <div className="array-equation">
          <span data-active={filled === 0}>{filled >= 1 ? 2 : '?'}</span> &times;{' '}
          <span data-active={filled === 1}>{filled >= 2 ? 3 : '?'}</span> ={' '}
          <span data-active={filled === 2}>{done ? 6 : '?'}</span>
        </div>
        <Choices className="array-choices" values={[2, 3, 4, 6]}
          pressed={step % 2 === 1 ? [2, 3, 6][filled] : undefined} correct={done ? 6 : undefined} />
        <Feedback>{done && 'Nice!'}</Feedback>
      </>;
    }
  }
}

export function LivingArtwork({ game, animate = true }: { game: GameId; animate?: boolean }) {
  const artwork = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const element = artwork.current;
    if (!element || !animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let intersects = false;
    const startWhenVisible = () => {
      if (intersects && document.visibilityState === 'visible') {
        observer.disconnect();
        document.removeEventListener('visibilitychange', startWhenVisible);
        setVisible(true);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      startWhenVisible();
    }, { threshold: 0.5 });
    observer.observe(element);
    document.addEventListener('visibilitychange', startWhenVisible);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', startWhenVisible);
    };
  }, [animate]);

  useEffect(() => {
    if (!visible) return;
    const timers = beats[game].map((ms, i) => window.setTimeout(() => setStep(i + 1), ms));
    timers.push(window.setTimeout(() => setSettled(true), duration));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [game, visible]);

  return <div className="living-artwork" ref={artwork} inert data-preview-step={step}
    data-preview-state={settled ? 'settled' : visible ? 'playing' : 'waiting'}>
    <Scene game={game} step={step} />
  </div>;
}
