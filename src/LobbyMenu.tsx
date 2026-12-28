import { useEffect, useRef, useState } from 'react';

// Overflow menu in the lobby header: a disclosure button and a list of links that floats over the page.
export function LobbyMenu({ mostPlayed, onMostPlayedChange }: {
  mostPlayed?: boolean;
  onMostPlayedChange: (enabled: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div className="lobby-menu" ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}>
      <button type="button" className="lobby-menu-toggle" ref={toggle} aria-label="Menu" aria-expanded={open}
        aria-controls="lobby-menu-list" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
          <path d="M4 6.5h16M4 12h16M4 17.5h16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
      <ul className="lobby-menu-list" id="lobby-menu-list" hidden={!open}>
        <li><a href="?view=stats">Stats</a></li>
        <li>
          <details className="lobby-about">
            <summary>About &amp; contact</summary>
            <p>TrainYoBrain helps kids practice what they learn at home or at school. Short, playful games make repetition fun, with simple visuals that help kids focus on the skill they are practicing.</p>
            <p>The free browser games cover skills like counting dots, seeing how numbers fit together, practicing addition and unscrambling words.</p>
            <ul>
              <li><a href="https://github.com/caltseng">Creator's GitHub profile</a></li>
              <li><a href="https://github.com/caltseng/trainyobrain">TrainYoBrain source on GitHub</a></li>
            </ul>
          </details>
        </li>
        <li><a href="https://github.com/caltseng/trainyobrain/issues/new">Feedback and requests</a></li>
        {mostPlayed !== undefined && <li>
          <details className="lobby-flights">
            <summary>Feature flights</summary>
            <label><input type="checkbox" checked={mostPlayed}
              onChange={(event) => onMostPlayedChange(event.target.checked)} /> Most played</label>
          </details>
        </li>}
      </ul>
    </div>
  );
}
