import type { CSSProperties } from 'react';
import './arcade-celebration.css';
import type { ArcadeCelebrationVariant } from './arcade.ts';

const ink = '#1e0f2b';
const lime = '#ccff5a';
const purple = '#b98cff';
const sky = '#59d8ff';
const coral = '#ff7a6b';
const colors = [coral, sky, '#ffd24a', purple, '#fff'];
const numbers = ['7', '3', '+', '6', '4', '10', '8', '2', '=', '9', '1', '5'];
const tileHeights = [40, 0, 95, 20, 120, 60];

function Brain({ lifting = false }: { lifting?: boolean }) {
  return (
    <g transform="translate(300 400) scale(.5) translate(-256 -446)">
      <path fill={lime} d="M256 67.1A70.3 70.3 0 0 1 368.6 95.2A54.2 54.2 0 0 1 433.2 153.7A104.9 104.9 0 0 1 454.3 242.1A64.8 64.8 0 0 1 440.6 348A57.5 57.5 0 0 1 373.4 417.5A73.4 73.4 0 0 1 256 445.8A73.4 73.4 0 0 1 138.6 417.5A57.5 57.5 0 0 1 71.4 348A64.8 64.8 0 0 1 57.7 242.1A104.9 104.9 0 0 1 78.8 153.7A54.2 54.2 0 0 1 143.4 95.2A70.3 70.3 0 0 1 256 67.1Z" />
      <path fill={purple} d="M59.7 161.1Q256 152.1 452.4 161.1Q467.2 161.9 468 176.8L468.9 216.4Q468.9 232.1 452.4 232.1Q256 230.4 59.7 232.1Q43.2 232.1 43.2 216.4L44 176.8Q44.8 161.9 59.7 161.1Z" />
      <g className="eyes-open" fill={ink}>
        <ellipse cx="195.3" cy="297.3" rx="27.2" ry="37.9" />
        <ellipse cx="316.7" cy="297.3" rx="27.2" ry="37.9" />
      </g>
      {lifting && <path className="eyes-strain" fill="none" stroke={ink} strokeWidth="18"
        strokeLinecap="round" strokeLinejoin="round" d="M172 274L216 298L172 322M340 274L296 298L340 322" />}
      <path className="eyes-happy" fill="none" stroke={ink} strokeWidth="20" strokeLinecap="round"
        d="M165 312Q195 262 225 312M287 312Q317 262 347 312" />
    </g>
  );
}

function Burst({ tiles = false }: { tiles?: boolean }) {
  const count = tiles ? numbers.length : 16;
  return Array.from({ length: count }, (_, i) => {
    const side = (i / (count - 1)) * 2 - 1;
    const color = colors[i % colors.length];
    const x = Math.round(side * 285);
    const y = Math.round((tiles ? -270 : -125) + Math.abs(side) * 50 +
      (tiles ? tileHeights[i % tileHeights.length] : (i % 3) * 22));
    const rotation = (side < 0 ? -1 : 1) * (tiles ? 30 + (i * 37) % 80 : 400);
    return (
      <g key={i} transform={tiles ? 'translate(300 300)' : 'translate(300 165)'}>
        <g className="bit" style={{ '--x': `${x}px`, '--y': `${y}px`, '--r': `${rotation}deg`, '--w': `${(i % 4) * 30}ms` } as CSSProperties}>
          {tiles ? <>
            <rect x="-26" y="-26" width="52" height="52" rx="14" fill={color} />
            <text y="11" fontSize="30">{numbers[i]}</text>
          </> : i % 2 ? <circle r="8" fill={color} /> :
            <rect x="-7" y="-11" width="14" height="22" rx="5" fill={color} />}
        </g>
      </g>
    );
  });
}

function Lift() {
  return (
    <>
      <ellipse cx="300" cy="408" rx="120" ry="10" fill={ink} />
      <Burst />
      <path fill="none" stroke={lime} strokeWidth="24" strokeLinecap="round" d="M172 330H225M428 330H375" />
      <g className="arm" fill={lime}>
        <rect x="160" y="165" width="24" height="165" />
        <rect x="416" y="165" width="24" height="165" />
      </g>
      <g className="weight">
        <rect x="42" y="159" width="516" height="12" rx="6" fill="#fff" />
        <rect x="116" y="133" width="18" height="64" rx="8" fill={purple} />
        <rect x="466" y="133" width="18" height="64" rx="8" fill={purple} />
        <rect x="54" y="121" width="58" height="88" rx="16" fill={coral} />
        <rect x="488" y="121" width="58" height="88" rx="16" fill={sky} />
        <text x="83" y="179" fontSize="42">5</text>
        <text x="517" y="179" fontSize="42">5</text>
        <circle cx="172" cy="165" r="18" fill={lime} />
        <circle cx="428" cy="165" r="18" fill={lime} />
      </g>
      <g className="brain-body"><Brain lifting /></g>
      <g fill={sky}>
        <path className="sweat" style={{ '--x': '-26px' } as CSSProperties} d="M196 232q-12 16 0 22q12-6 0-22Z" />
        <path className="sweat" style={{ '--x': '26px' } as CSSProperties} d="M404 232q-12 16 0 22q12-6 0-22Z" />
      </g>
    </>
  );
}

function Flip() {
  return (
    <>
      <ellipse className="shadow" cx="300" cy="408" rx="105" ry="10" fill={ink} />
      <ellipse className="ring" cx="300" cy="404" rx="150" ry="18" fill="none" stroke={purple} strokeWidth="6" />
      <Burst tiles />
      <g className="hop"><g className="brain-body"><g className="spin"><Brain /></g></g></g>
    </>
  );
}

const gold = '#ffd24a';
const star = 'M0-22L6-6L22 0L6 6L0 22L-6 6L-22 0L-6-6Z';
const sparks = [
  [140, 132, lime], [462, 118, sky], [108, 252, gold], [494, 238, '#fff'], [206, 72, coral], [398, 64, purple],
] as const;

// A crowned Headband Brain holding a "Personal best" banner, distinct from the run-finish lift and flip.
function Best({ time }: { time: string }) {
  return (
    <>
      {sparks.map(([x, y, color], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path className="spark" d={star} fill={color} style={{ '--w': `${(i % 3) * 70}ms` } as CSSProperties} />
        </g>
      ))}
      <g className="best-brain"><g transform="translate(0 -50)"><Brain /></g></g>
      <g className="crown">
        <g transform="rotate(-8 300 178)">
          <path fill={gold} stroke={ink} strokeWidth="6" strokeLinejoin="round"
            d="M238 180L244 116L272 148L300 98L328 148L356 116L362 180Z" />
          <circle cx="244" cy="116" r="9" fill={gold} stroke={ink} strokeWidth="5" />
          <circle cx="300" cy="98" r="9" fill={gold} stroke={ink} strokeWidth="5" />
          <circle cx="356" cy="116" r="9" fill={gold} stroke={ink} strokeWidth="5" />
          <circle cx="268" cy="164" r="8" fill={sky} />
          <circle cx="300" cy="160" r="9" fill={purple} />
          <circle cx="332" cy="164" r="8" fill={coral} />
        </g>
      </g>
      <g className="banner">
        <path fill={purple} d="M138 344H86L104 374L86 404H138ZM462 344H514L496 374L514 404H462Z" />
        <rect x="120" y="326" width="360" height="98" rx="20" fill={lime} stroke={ink} strokeWidth="6" />
        <text x="300" y="368" fontSize="38">Personal best</text>
        <text x="300" y="410" fontSize="34">{time}</text>
      </g>
    </>
  );
}

export function PersonalBest({ time }: { time: string }) {
  return (
    <div className="personal-best" aria-hidden="true">
      <svg className="best-celebration" data-variant="best" viewBox="60 40 480 392" focusable="false">
        <Best time={time} />
      </svg>
    </div>
  );
}

export function ArcadeCelebration({ variant, time = '' }: { variant: ArcadeCelebrationVariant | 'best'; time?: string }) {
  return (
    <svg className="arcade-celebration" data-variant={variant} viewBox={variant === 'best' ? '0 30 600 400' : '0 0 600 430'}
      aria-hidden="true" focusable="false">
      {variant === 'best' ? <Best time={time} /> : variant === 'lift' ? <Lift /> : <Flip />}
    </svg>
  );
}
