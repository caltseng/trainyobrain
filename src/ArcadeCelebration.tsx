import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import './arcade-celebration.css';
import './arcade-victory-scenes.css';
import type { ArcadeCelebrationVariant } from './arcade.ts';
import { useGameSound } from './GameSound.tsx';
import { brainPath, Headband, headbandPath, PlayerBadge } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';

const ink = '#1e0f2b';
const lime = '#ccff5a';
const purple = '#b98cff';
const sky = '#59d8ff';
const coral = '#ff7a6b';
const gold = '#ffd24a';
const colors = [coral, sky, gold, purple, '#fff'];
const numbers = ['7', '3', '+', '6', '4', '10', '8', '2', '=', '9', '1', '5'];
const tileHeights = [40, 0, 95, 20, 120, 60];

export function Brain({ strain = false }: { strain?: boolean }) {
  const player = currentPlayer();
  return (
    <g transform="translate(300 400) scale(.5) translate(-256 -446)">
      <path fill={lime} d={brainPath} />
      {player ? <Headband look={player.look} /> : <path fill={purple} d={headbandPath} />}
      <g className="eyes-open" fill={ink}>
        <ellipse cx="195.3" cy="297.3" rx="27.2" ry="37.9" />
        <ellipse cx="316.7" cy="297.3" rx="27.2" ry="37.9" />
      </g>
      {strain && <path className="eyes-strain" fill="none" stroke={ink} strokeWidth="18"
        strokeLinecap="round" strokeLinejoin="round" d="M172 274L216 298L172 322M340 274L296 298L340 322" />}
      <path className="eyes-happy" fill="none" stroke={ink} strokeWidth="20" strokeLinecap="round"
        d="M165 312Q195 262 225 312M287 312Q317 262 347 312" />
    </g>
  );
}

function Burst({ tiles = false, y: originY = tiles ? 300 : 165 }: { tiles?: boolean; y?: number }) {
  const count = tiles ? numbers.length : 16;
  return Array.from({ length: count }, (_, i) => {
    const side = (i / (count - 1)) * 2 - 1;
    const color = colors[i % colors.length];
    const x = Math.round(side * 285);
    const y = Math.round((tiles ? -270 : -125) + Math.abs(side) * 50 +
      (tiles ? tileHeights[i % tileHeights.length] : (i % 3) * 22));
    const rotation = (side < 0 ? -1 : 1) * (tiles ? 30 + (i * 37) % 80 : 400);
    return (
      <g key={i} transform={`translate(300 ${originY})`}>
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
      <g className="brain-body"><Brain strain /></g>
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

function Smash() {
  return (
    <>
      <ellipse className="shadow" cx="300" cy="408" rx="105" ry="10" fill={ink} />
      <Burst y={110} />
      <g className="ten">
        <rect x="232" y="14" width="136" height="88" rx="20" fill={gold} />
        <text x="300" y="80" fontSize="62">10</text>
        <path className="crack" d="M302 14L290 36L308 54L292 76L303 102" fill="none"
          stroke="#26123d" strokeWidth="7" strokeLinejoin="round" />
      </g>
      {([[-1, 95, coral], [1, 505, sky]] as const).map(([side, x, color]) => (
        <g className="five" key={side} style={{ '--fx': `${-side * 171}px`, '--fr': `${side * 360}deg` } as CSSProperties}>
          <g className="tile-x"><g className="tile-y"><g className="tile-spin">
            <rect x={x - 44} y="312" width="88" height="88" rx="20" fill={color} />
            <text x={x} y="377" fontSize="60">5</text>
          </g></g></g>
        </g>
      ))}
      <g className="hop"><g className="brain-body"><Brain strain /></g></g>
    </>
  );
}

function Blast() {
  const stars = [[60, 70, 5], [120, 190, 4], [80, 300, 4], [520, 60, 5],
    [480, 190, 4], [545, 280, 5], [200, 40, 3], [440, 30, 3]];
  return (
    <>
      <g fill="#fff" opacity=".55">
        {stars.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}
      </g>
      <ellipse className="shadow" cx="300" cy="408" rx="105" ry="10" fill={ink} />
      {[-90, -50, 50, 90].map((x) => (
        <circle key={x} className="puff" style={{ '--x': `${x}px` } as CSSProperties}
          cx={300 + x} cy="398" r="26" fill="#e9dcff" />
      ))}
      <Burst y={330} />
      {[3, 2, 1].map((n, i) => (
        <text key={n} className="count" style={{ '--at': `${50 + i * 400}ms` } as CSSProperties}
          x="300" y="180" fontSize="120">{n}</text>
      ))}
      <g className="fly"><g className="sway">
        <g className="chute">
          <path d="M174 128L222 262M258 128L262 230M342 128L338 230M426 128L378 262" stroke="#fff" strokeWidth="4" />
          <path fill={coral} d="M170 130Q180 16 300 16Q420 16 430 130Q408 108 386 130Q365 108 343 130Q322 108 300 130Q278 108 257 130Q235 108 214 130Q192 108 170 130Z" />
          <path fill={gold} d="M257 130Q250 40 300 16Q350 40 343 130Q322 108 300 130Q278 108 257 130Z" />
        </g>
        <g className="flame"><g className="flicker">
          <path fill={coral} d="M240 380Q236 450 300 520Q364 450 360 380Z" />
          <path fill={gold} d="M264 380Q262 430 300 476Q338 430 336 380Z" />
        </g></g>
        <g className="brain-body"><Brain strain /></g>
      </g></g>
    </>
  );
}

function Arms() {
  return (
    <g fill="none" stroke={lime} strokeWidth="24" strokeLinecap="round">
      <path className="arm-left" d="M214 322L152 244" />
      <path className="arm-right" d="M386 322L448 244" />
    </g>
  );
}

function Dance() {
  return (
    <>
      <g className="beams">
        <path fill={sky} opacity=".2" d="M292 62L20 400H150Z" />
        <path fill={gold} opacity=".2" d="M296 62L230 400H370L304 62Z" />
        <path fill={coral} opacity=".2" d="M308 62L450 400H580Z" />
      </g>
      <g className="ball">
        <path d="M300-40V24" stroke="#fff" strokeWidth="4" />
        <circle cx="300" cy="64" r="42" fill="#e9dcff" />
        <g fill="none" stroke="#8a63c9" strokeWidth="3">
          <circle cx="300" cy="64" r="42" />
          <ellipse cx="300" cy="64" rx="20" ry="42" />
          <path d="M300 22V106M258 64H342M265 42H335M265 86H335" />
        </g>
        <path fill="#fff" d="M279 38l4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" />
      </g>
      <g className="floor">
        {[coral, sky, gold, purple, coral, sky].map((color, i) => (
          <g key={i}>
            <rect x={33 + i * 90} y="400" width="84" height="28" rx="8" fill={color} />
            <text x={75 + i * 90} y="421" fontSize="20">{i + 1}</text>
          </g>
        ))}
      </g>
      <Burst y={230} />
      <g className="side"><g className="brain-body"><Arms /><Brain /></g></g>
    </>
  );
}

function Finish() {
  const checks = useId();
  return (
    <>
      <defs>
        <pattern id={checks} x="96" y="36" width="48" height="48" patternUnits="userSpaceOnUse">
          <path fill={ink} d="M0 0h24v24H0zM24 24h24v24H24z" />
        </pattern>
      </defs>
      <path fill="#3b2160" d="M262 236H338L560 430H40Z" />
      <rect x="110" y="50" width="16" height="300" rx="6" fill="#e9dcff" />
      <rect x="474" y="50" width="16" height="300" rx="6" fill="#e9dcff" />
      <rect x="96" y="36" width="408" height="48" fill="#fff" />
      <rect x="96" y="36" width="408" height="48" fill={`url(#${checks})`} />
      <Burst y={200} />
      <g fill="none" stroke={coral} strokeWidth="14" strokeLinecap="round">
        <path className="end-left" d="M118 262q-14 28 0 54q14 26 2 54" />
        <path className="end-right" d="M482 262q14 28 0 54q-14 26-2 54" />
      </g>
      <g className="run">
        <ellipse cx="300" cy="410" rx="96" ry="9" fill={ink} />
        <g className="leg-left">
          <rect x="256" y="358" width="22" height="44" fill={lime} />
          <rect x="240" y="392" width="46" height="20" rx="10" fill={purple} />
        </g>
        <g className="leg-right">
          <rect x="322" y="358" width="22" height="44" fill={lime} />
          <rect x="314" y="392" width="46" height="20" rx="10" fill={purple} />
        </g>
        <g transform="translate(0 -26)"><g className="bob"><Arms /><Brain /></g></g>
      </g>
      <path className="tape" d="M118 262H482" stroke={coral} strokeWidth="14" />
    </>
  );
}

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
  const player = currentPlayer();
  return (
    <div className="personal-best" aria-hidden="true">
      <svg className="best-celebration" data-variant="best" viewBox="60 40 480 392" focusable="false">
        <Best time={time} />
      </svg>
      {player && <p className="best-player"><PlayerBadge player={player} /><span>{player.name}</span></p>}
    </div>
  );
}

const scenes = { lift: Lift, flip: Flip, smash: Smash, blast: Blast, dance: Dance, finish: Finish } satisfies
  Record<ArcadeCelebrationVariant, () => React.JSX.Element>;

const motionQuery = '(prefers-reduced-motion: no-preference)';

function subscribeToMotion(onChange: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function allowsMotion() {
  return window.matchMedia(motionQuery).matches;
}

export function ArcadeCelebration({ variant, time = '' }: { variant: ArcadeCelebrationVariant | 'best'; time?: string }) {
  const canReplay = useSyncExternalStore(subscribeToMotion, allowsMotion);
  const [replay, setReplay] = useState(0);
  const { play } = useGameSound();
  const cue = variant === 'best' ? 'arcadeBest' : 'victory';
  const started = useRef(false);
  useLayoutEffect(() => {
    if (started.current) return;
    started.current = true;
    play(cue, { alreadyUnlocked: true });
  }, [cue, play]);

  const Scene = variant === 'best' ? Best : scenes[variant];
  const art = (
    <svg key={replay} className="arcade-celebration" data-variant={variant} viewBox={variant === 'best' ? '0 30 600 400' : '0 0 600 430'}
      aria-hidden="true" focusable="false">
      <Scene time={time} />
    </svg>
  );
  return canReplay ? (
    <button type="button" className="arcade-replay" aria-label="Replay animation" onClick={() => {
      setReplay((previous) => previous + 1);
      play(cue);
    }}>
      {art}
    </button>
  ) : art;
}
