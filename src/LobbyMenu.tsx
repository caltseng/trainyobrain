import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SettingsPage } from './SettingsPage.tsx';

const menuIcons = {
  stats: 'M3 13h2v4H3zM8 9h2v8H8zM13 4h2v13h-2z',
  about: 'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-8v4m0-8v.1',
  feedback: 'M4 3h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7l-5 3V5a2 2 0 0 1 2-2Zm2 5h8m-8 3h5',
  settings: 'M3 5h5m4 0h5M3 10h9m4 0h1M3 15h2m4 0h8M8 3v4m4 1v4m-7 1v4',
};

function MenuIcon({ name }: { name: keyof typeof menuIcons }) {
  return (
    <span className="lobby-menu-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <path d={menuIcons[name]} />
      </svg>
    </span>
  );
}

export function LobbyMenu({ onSettingsClose }: { onSettingsClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLUListElement>(null);
  const settings = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (!settingsOpen) return;
    settings.current?.showModal();
    settings.current?.querySelector('h2')?.focus();
  }, [settingsOpen]);

  function closeSettings() {
    settings.current?.close();
    setSettingsOpen(false);
    onSettingsClose?.();
    toggle.current?.focus();
  }

  useLayoutEffect(() => {
    const anchor = root.current;
    const list = panel.current;
    if (!open || !anchor || !list) return;
    const fitPanel = () => {
      const { top, bottom } = anchor.getBoundingClientRect();
      const below = document.documentElement.clientHeight - bottom;
      const above = top;
      const openAbove = below < 220 && above > below;
      list.toggleAttribute('data-above', openAbove);
      list.style.setProperty('--lobby-menu-space', `${openAbove ? above : below}px`);
    };
    fitPanel();
    window.addEventListener('resize', fitPanel);
    window.addEventListener('scroll', fitPanel, { passive: true });
    return () => {
      window.removeEventListener('resize', fitPanel);
      window.removeEventListener('scroll', fitPanel);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [open]);

  return (
    <div className="lobby-menu" ref={root}
      onBlur={(event) => {
        // Tapping non-focusable panel content can move focus to the enclosing main.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next) && !next.contains(event.currentTarget)) setOpen(false);
      }}>
      <button type="button" className="lobby-menu-toggle" ref={toggle} aria-label="Menu" aria-expanded={open}
        aria-controls="lobby-menu-list" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
          <path d="M4 6.5h16M4 12h16M4 17.5h16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
      <ul className="lobby-menu-list" id="lobby-menu-list" ref={panel} hidden={!open}>
        <li><a className="lobby-menu-row" href="?view=stats"><MenuIcon name="stats" />Stats</a></li>
        <li>
          <details className="lobby-about">
            <summary className="lobby-menu-row"><MenuIcon name="about" />About &amp; contact</summary>
            <div className="lobby-about-content">
              <p>TrainYoBrain helps kids practice what they learn at home or at school. Short, playful games make repetition fun, with simple visuals that help kids focus on the skill they are practicing.</p>
              <p>The free browser games cover skills like counting dots, seeing how numbers fit together, practicing addition and unscrambling words.</p>
              <ul>
                <li><a href="mailto:calebt.dev@gmail.com">calebt.dev@gmail.com</a></li>
                <li><a href="https://github.com/caltseng">Creator's GitHub profile</a></li>
                <li><a href="https://github.com/caltseng/trainyobrain">TrainYoBrain source on GitHub</a></li>
              </ul>
            </div>
          </details>
        </li>
        <li><a className="lobby-menu-row" href="https://github.com/caltseng/trainyobrain/issues/new">
          <MenuIcon name="feedback" /><span>Feedback and requests</span>
        </a></li>
        <li><button type="button" className="lobby-menu-row" aria-haspopup="dialog" onClick={() => {
          setOpen(false);
          setSettingsOpen(true);
        }}><MenuIcon name="settings" />Parent settings</button></li>
      </ul>
      {settingsOpen && <dialog className="parent-settings-panel" ref={settings} aria-labelledby="settings-heading"
        onCancel={(event) => {
          event.preventDefault();
          closeSettings();
        }}>
        <button type="button" className="parent-settings-close" onClick={closeSettings}>Close</button>
        <SettingsPage panel />
      </dialog>}
    </div>
  );
}
