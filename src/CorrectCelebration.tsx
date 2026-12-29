import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Brain } from './ArcadeCelebration.tsx';
import './correct-celebration.css';

type Board = 'frame' | 'quicksum' | 'grid' | 'rows' | 'petals' | 'wordmix' | 'missing' | 'firstletter' | 'multiply' | 'fraction' | 'picturepick';
type Spot = { x: number; y: number; size: number };
type Geometry = { width: number; height: number; spot: Spot };

function badgeSpot(host: HTMLElement, bounds: DOMRect, board: Board): Spot {
  const { width, height } = bounds;
  const center = { x: width / 2, y: height / 2 };
  const within = (rect: DOMRect) => ({
    x: rect.left - bounds.left + rect.width / 2,
    y: rect.top - bounds.top + rect.height / 2,
  });
  if (board === 'quicksum') {
    const style = getComputedStyle(host);
    const bottom = parseFloat(style.getPropertyValue('--correct-badge-bottom'));
    if (bottom > 0) return { x: width - 2 * bottom, y: height - bottom, size: 1.6 * bottom };
    const lane = parseFloat(style.paddingInlineEnd);
    return { x: width - lane / 2, y: center.y, size: lane * .8 };
  }
  if (board === 'missing') {
    const gap = parseFloat(getComputedStyle(host).marginBottom);
    return { x: center.x, y: height + gap / 2, size: gap * .65 };
  }
  if (board === 'rows') {
    const distance = (spot: Spot) => Math.hypot(spot.x - center.x, spot.y - center.y);
    const free = Array.from(host.querySelectorAll('.tile[aria-pressed=false]'), (tile) => {
      const rect = tile.getBoundingClientRect();
      return { ...within(rect), size: Math.min(88, rect.width, rect.height) * .9 };
    }).sort((a, b) => distance(a) - distance(b));
    if (free[0]) return free[0];
    return { x: center.x, y: height, size: 46 };
  }
  if (board === 'grid') {
    const grid = host.querySelector('.grid-sum-board')?.getBoundingClientRect();
    if (grid) return { ...within(grid), size: Math.min(124, grid.width / 3) };
  }
  if (board === 'petals') {
    const flower = host.querySelector('.flower-center')?.getBoundingClientRect();
    if (flower) return { ...within(flower), size: Math.min(92, flower.width) };
  }
  return { ...center, size: Math.min(100, height * .9) };
}

function CelebrationArt({ width, height, spot, round }: Geometry & { round: boolean }) {
  const mid = width / 2;
  const pad = 5;
  const bottom = height - pad;
  const radius = Math.min(18, (bottom - pad) / 2);
  const half = (side: number) => {
    if (round) return `M${mid} ${bottom}A${mid - pad} ${height / 2 - pad} 0 0 ${side < 0 ? 1 : 0} ${mid} ${pad}`;
    const edge = side < 0 ? pad : width - pad;
    const tangent = edge - side * radius;
    return `M${mid} ${bottom}H${tangent}Q${edge} ${bottom} ${edge} ${bottom - radius}V${pad + radius}Q${edge} ${pad} ${tangent} ${pad}H${mid}`;
  };
  return <>
    <div className="correct-peek" style={round ? { '--flower-radius': `${mid}px` } as CSSProperties : undefined}>
      <svg className="correct-brain" viewBox="155 200 290 195">
        <path d="M217 342L157 262M383 342L443 262" fill="none" stroke="#ccff5a" strokeWidth="23" strokeLinecap="round" />
        <Brain />
      </svg>
    </div>
    <svg className="correct-lap" viewBox={`0 0 ${width} ${height}`} fill="none" strokeLinecap="round">
      {[-1, 1].map((side) => <path key={side} d={half(side)} pathLength="1" strokeWidth="10" />)}
    </svg>
    <div className="correct-badge-spot" style={{ left: spot.x, top: spot.y, width: spot.size }}>
      <svg className="correct-badge" viewBox="0 0 124 124">
        <circle cx="62" cy="62" r="58" fill="#cdff64" stroke="#21112e" strokeWidth="7" />
        <path d="M36 64L55 83L90 43" fill="none" stroke="#21112e" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
    {['#ffd24a', '#59d8ff', '#ff7a6b', '#fff', '#ffd24a', '#59d8ff', '#ff7a6b', '#fff'].map((color, i) => {
      const angle = i * Math.PI / 4 + .3;
      return <svg className="correct-star" key={i} viewBox="0 0 30 30" fill={color}
        style={{ '--x': `${Math.cos(angle) * 112}px`, '--y': `${Math.sin(angle) * 112}px` } as CSSProperties}>
        <path d="M15 0L19 11L30 15L19 19L15 30L11 19L0 15L11 11Z" />
      </svg>;
    })}
  </>;
}

export function CorrectCelebration({ board }: { board: Board }) {
  const layer = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<Geometry>();

  useLayoutEffect(() => {
    const element = layer.current;
    const host = element?.parentElement;
    if (!element || !host) return;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      if (bounds.width && bounds.height) {
        setGeometry({ width: bounds.width, height: bounds.height, spot: badgeSpot(host, bounds, board) });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [board]);

  return (
    <div className="correct-celebration" data-board={board} aria-hidden="true" ref={layer}>
      {geometry && <CelebrationArt {...geometry} round={board === 'petals'} />}
    </div>
  );
}
