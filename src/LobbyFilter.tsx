import { useEffect, useRef, useState } from 'react';
import { gameFilters, type GameFilter } from './display-preferences.ts';

export function LobbyFilter({ value, onChange }: { value: GameFilter; onChange: (filter: GameFilter) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const active = value !== 'All';

  function close() {
    toggle.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const closeOnKey = (event: KeyboardEvent) => {
      const choosing = event.key === 'Enter' && event.target instanceof HTMLInputElement && root.current?.contains(event.target);
      if (event.key !== 'Escape' && !choosing) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnKey, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnKey, true);
    };
  }, [open]);

  return (
    <div className="lobby-filter" ref={root}
      onBlur={(event) => {
        // Tapping non-focusable panel content can move focus to the enclosing main.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next) && !next.contains(event.currentTarget)) setOpen(false);
      }}>
      <button type="button" className="icon-button lobby-filter-toggle" ref={toggle} data-active={active}
        aria-label={active ? `Filter games: ${value}` : 'Filter games'} aria-expanded={open}
        aria-controls="lobby-filter-panel" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill={active ? 'currentColor' : 'none'} stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M4 5h16l-6 7.5V18l-4 2v-7.5z" />
        </svg>
      </button>
      <fieldset className="game-filter" id="lobby-filter-panel" hidden={!open}>
        <legend className="visually-hidden">Filter games</legend>
        {gameFilters.map((filter) => <label key={filter}>
          <input type="radio" name="game-filter" checked={value === filter} onChange={() => onChange(filter)} />
          {/* A tap or click finishes the choice; arrow keys keep the panel open to compare filters. */}
          <span onClick={close}>{filter}</span>
        </label>)}
      </fieldset>
    </div>
  );
}
