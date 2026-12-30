import { useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { grades, isGrade, type Grade } from './grades.ts';
import {
  addPlayer,
  changePlayerLook,
  choosePlayer,
  currentPlayer,
  hasEarlierData,
  loadPlayers,
  looks,
  nameLimit,
  nextPlayerLook,
  playerLimit,
  readPlayerRoster,
  removePlayer,
  editPlayer,
  withPlayerRosterWrite,
  type Player,
} from './players.ts';

const ink = '#1e0f2b';
const lime = '#ccff5a';
export const brainPath = 'M256 67.1A70.3 70.3 0 0 1 368.6 95.2A54.2 54.2 0 0 1 433.2 153.7A104.9 104.9 0 0 1 454.3 242.1A64.8 64.8 0 0 1 440.6 348A57.5 57.5 0 0 1 373.4 417.5A73.4 73.4 0 0 1 256 445.8A73.4 73.4 0 0 1 138.6 417.5A57.5 57.5 0 0 1 71.4 348A64.8 64.8 0 0 1 57.7 242.1A104.9 104.9 0 0 1 78.8 153.7A54.2 54.2 0 0 1 143.4 95.2A70.3 70.3 0 0 1 256 67.1Z';
export const headbandPath = 'M59.7 161.1Q256 152.1 452.4 161.1Q467.2 161.9 468 176.8L468.9 216.4Q468.9 232.1 452.4 232.1Q256 230.4 59.7 232.1Q43.2 232.1 43.2 216.4L44 176.8Q44.8 161.9 59.7 161.1Z';

function starPath() {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 ? 24 : 58;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return `${i ? 'L' : 'M'}${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`;
  }).join('') + 'Z';
}

const symbols: Record<(typeof looks)[number]['symbol'], string> = {
  star: starPath(),
  moon: 'M18-52A54 54 0 1 0 18 52A42 42 0 1 1 18-52Z',
  bolt: 'M14-58L-34 8H-4L-16 58L34-12H4Z',
  heart: 'M0 48C-70 4-56-52-20-52C-8-52 0-42 0-34C0-42 8-52 20-52C56-52 70 4 0 48Z',
  flower: 'M0-20A20 20 0 1 1 0-56A20 20 0 1 1 0-20ZM19-6A20 20 0 1 1 53-17A20 20 0 1 1 19-6ZM12 16A20 20 0 1 1 33 45A20 20 0 1 1 12 16ZM-12 16A20 20 0 1 1-33 45A20 20 0 1 1-12 16ZM-19-6A20 20 0 1 1-53-17A20 20 0 1 1-19-6ZM0-14A14 14 0 1 1 0 14A14 14 0 1 1 0-14Z',
  diamond: 'M0-58L42 0L0 58L-42 0Z',
};

const icons = {
  color: 'M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 1.5-3.3 1.6 1.6 0 0 1 1.2-2.7H19a2 2 0 0 0 2-2A9 9 0 0 0 12 3Z M7 12h.01 M10 7h.01 M15 7h.01 M18 11h.01',
  rename: 'M4 20h4L19 9l-4-4L4 16Z M13.5 6.5l4 4',
  remove: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  save: 'M5 12.5l4.5 4.5L19 7',
  cancel: 'M6 6l12 12 M18 6L6 18',
  add: 'M12 5v14 M5 12h14',
  addPlayer: 'M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8Z M2 21v-1a6 6 0 0 1 12 0v1 M19 8v6 M16 11h6',
  players: 'M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8Z M2 21v-1a6 6 0 0 1 12 0v1 M16 3.5a4 4 0 0 1 0 7.5 M18 14a6 6 0 0 1 4 6v1',
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

// The player's headband, drawn in the Headband Brain's 512-unit space.
export function Headband({ look }: { look: number }) {
  const { color, symbol } = looks[look] ?? looks[0];
  return (
    <>
      <path fill={color} d={headbandPath} />
      <circle cx="256" cy="196" r="86" fill={color} stroke={ink} strokeWidth="12" />
      <path fill={ink} transform="translate(256 196)" d={symbols[symbol]} />
    </>
  );
}

export function PlayerBadge({ player, className = 'player-badge' }: { player: Pick<Player, 'look'>; className?: string }) {
  return (
    <svg className={className} viewBox="38 60 436 392" aria-hidden="true" focusable="false">
      <path fill={lime} d={brainPath} />
      <Headband look={player.look} />
      <g fill={ink}>
        <ellipse cx="195.3" cy="317" rx="27.2" ry="37.9" />
        <ellipse cx="316.7" cy="317" rx="27.2" ry="37.9" />
      </g>
    </svg>
  );
}

function HeadbandChooser({ label, value, onChange, automatic }: {
  label: string;
  value: number | undefined;
  onChange: (look: number | undefined) => void;
  automatic?: number;
}) {
  const name = useId();
  const look = value ?? automatic ?? 0;
  return (
    <fieldset className="headband-chooser">
      <legend className="visually-hidden">{label}</legend>
      <p className="headband-preview" role="status">
        <PlayerBadge player={{ look }} />
        <span>Preview: {looks[look].label}</span>
      </p>
      <div className="headband-options">
        {automatic !== undefined && (
          <label className="headband-option">
            <input className="visually-hidden" type="radio" name={name} checked={value === undefined}
              onChange={() => onChange(undefined)} />
            <span className="headband-swatch">Auto</span>
          </label>
        )}
        {looks.map(({ color, label, symbol }, index) => (
          <label className="headband-option" key={symbol}>
            <input className="visually-hidden" type="radio" name={name} checked={value === index} aria-label={label}
              onChange={() => onChange(index)} />
            <span className="headband-swatch">
              <svg viewBox="-86 -86 172 172" aria-hidden="true" focusable="false">
                <circle r="86" fill={color} />
                <path fill={ink} d={symbols[symbol]} />
              </svg>
              <span>{label.split(' ')[0]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PlayerName({ player }: { player: Player }) {
  return <>{player.name}{player.grade && <> <span className="player-grade">{player.grade}</span></>}</>;
}

export function PlayerTag({ player = currentPlayer(), className = '' }: { player?: Player | null; className?: string }) {
  if (!player) return null;
  return (
    <p className={`player-tag ${className}`.trim()}>
      <PlayerBadge player={player} />
      <span><span className="visually-hidden">Player: </span><PlayerName player={player} /></span>
    </p>
  );
}

function useFocusTarget() {
  const pending = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!pending.current) return;
    const element = document.querySelector<HTMLElement>(pending.current);
    pending.current = null;
    element?.focus();
  });
  return { focus: (selector: string) => { pending.current = selector; } };
}

function GradePicker({ value, onChange, className }: {
  value?: Grade;
  onChange: (grade?: Grade) => void;
  className?: string;
}) {
  return (
    <label className={className}>
      <span>Grade</span>
      <select value={value ?? ''} onChange={({ target }) => onChange(isGrade(target.value) ? target.value : undefined)}>
        <option value="">General</option>
        {grades.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

type Row = { id: string; mode: 'edit' | 'remove' | 'color' } | null;

// Player management on the home page. Choosing an existing player takes two taps: Players, then the name.
// The players open in a modal dialog so the lobby below never moves.
export function PlayerBar({ onChange, message = '', switchPlayer = false }: {
  onChange: (message?: string) => void;
  message?: string;
  switchPlayer?: boolean;
}) {
  const readRoster = switchPlayer ? readPlayerRoster : loadPlayers;
  const [{ roster, warning: loadWarning }, setLoaded] = useState(() => readRoster());
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<Row>(null);
  const [draft, setDraft] = useState('');
  const [editGrade, setEditGrade] = useState<Grade>();
  const [addOpen, setAddOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [newLook, setNewLook] = useState<number>();
  const [grade, setGrade] = useState<Grade>();
  const [editLook, setEditLook] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  // Lobby confirmations are announced without taking space; warnings stay visible.
  const [status, setStatus] = useState({ text: message, shown: true });
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  // Declared before the focus target so a pending focus lands after the dialog opens or closes.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  const { focus } = useFocusTarget();
  const player = currentPlayer();
  const players = roster?.players ?? [];
  const canAdd = typed.trim().length > 0;
  const invalidName = typed.length > 0 && !canAdd;
  const creating = useRef(false);
  const removal = useRef<AbortController | null>(null);

  function cancelRemoval() {
    removal.current?.abort();
    removal.current = null;
  }

  function refresh() {
    setLoaded(readRoster());
  }

  function close(message = '', shown = false) {
    cancelRemoval();
    setOpen(false);
    setRow(null);
    setPending(null);
    setAddOpen(false);
    setTyped('');
    setNewLook(undefined);
    setGrade(undefined);
    setNotice('');
    setStatus({ text: message, shown });
    focus('#player-toggle');
  }

  async function choose(id: string) {
    const result = await withPlayerRosterWrite(() => choosePlayer(id));
    refresh();
    if (!result.ok) {
      close(result.warning, true);
      return;
    }
    const message = result.warning || `Playing as ${result.player!.name}.`;
    close(message, Boolean(result.warning));
    onChange(message);
  }
  async function create(name: string, takeEarlier: boolean) {
    if (creating.current) return;
    creating.current = true;
    const result = await withPlayerRosterWrite(() => addPlayer(name, takeEarlier, undefined, newLook, grade));
    creating.current = false;
    refresh();
    if (!result.ok) {
      setPending(null);
      setNotice(result.warning);
      focus('.player-add input');
      return;
    }
    const message = `${result.player!.name} added. Playing as ${result.player!.name}.`;
    close(message);
    onChange(message);
  }

  function pick(name: string) {
    if (players.length === 0 && hasEarlierData()) {
      setPending(name);
      setNotice('');
      focus('#player-earlier');
    } else create(name, false);
  }

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    if (canAdd) pick(typed);
  }

  async function submitEdit(event: FormEvent, entry: Player) {
    event.preventDefault();
    const result = await withPlayerRosterWrite(() => editPlayer(entry.id, { name: draft, grade: editGrade }));
    refresh();
    const savedName = result.ok ? result.player?.name : undefined;
    setNotice(!result.ok ? result.warning : savedName && savedName !== entry.name ? `Renamed to ${savedName}.` : 'Profile saved.');
    if (result.ok) {
      setRow(null);
      onChange();
      focus(`[data-player="${entry.id}"] .player-choice`);
    }
  }

  async function confirmRemove(target: Player) {
    if (removal.current) return;
    const request = new AbortController();
    removal.current = request;
    const result = await withPlayerRosterWrite(() => removePlayer(target.id), undefined, request.signal);
    if (removal.current !== request) return;
    removal.current = null;
    refresh();
    setRow(null);
    if (result.ok) onChange();
    setNotice(result.ok ? `${target.name} removed.${result.warning ? ` ${result.warning}` : ''}` : result.warning);
    focus('#player-close');
  }

  function closeColor(id: string) {
    setRow(null);
    focus(`[data-player="${id}"] .player-color-trigger`);
  }

  async function submitColor(event: FormEvent, entry: Player) {
    event.preventDefault();
    const result = await withPlayerRosterWrite(() => changePlayerLook(entry.id, editLook));
    setNotice(result.ok ? `Headband saved for ${entry.name}.` : result.warning);
    if (result.ok) {
      refresh();
      closeColor(entry.id);
    }
  }

  // Handling Escape here also covers browsers that skip a repeated cancel event.
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  return (
    <>
      <button type="button" id="player-toggle" className={switchPlayer ? undefined : 'player-toggle'} aria-haspopup="dialog" aria-expanded={open}
        aria-controls="player-panel"
        onClick={() => {
          refresh();
          setOpen(true);
          setNotice('');
          setStatus({ text: '', shown: false });
        }}>
        {switchPlayer ? 'Switch player' : player ? (
          <>
            <PlayerBadge player={player} />
            <span className="player-toggle-name"><span className="visually-hidden">Player: </span><PlayerName player={player} /></span>
          </>
        ) : (
          <>
            <Icon name={players.length ? 'players' : 'addPlayer'} />
            <span className="visually-hidden">{players.length ? 'Players' : 'Add player'}</span>
          </>
        )}
      </button>
      <dialog ref={dialog} className="player-panel" id="player-panel" aria-labelledby={title} onKeyDown={closeOnEscape}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}>
        {open && (<>
          <div className="player-panel-head">
            <h2 id={title}>Players</h2>
            <button type="button" id="player-close" className="icon-button" aria-label="Close" title="Close"
              onClick={() => close()}><Icon name="cancel" /></button>
          </div>
          {loadWarning && <p role="alert">{loadWarning}</p>}
          {players.length > 0 && (
            <ul className="player-list" aria-label="Players">
              {players.map((entry) => (
                <li key={entry.id} data-player={entry.id}>
                  {row?.id === entry.id && row.mode === 'edit' ? (
                    <form className="player-edit" onSubmit={(event) => submitEdit(event, entry)}>
                      <label>
                        <span className="visually-hidden">New name for {entry.name}</span>
                        <input value={draft} maxLength={nameLimit} autoComplete="off" spellCheck={false}
                          onChange={(event) => setDraft(event.target.value)} />
                      </label>
                      <GradePicker value={editGrade} onChange={setEditGrade} />
                      <div className="player-row-actions">
                        <button type="submit" className="primary icon-button" aria-label="Save" title="Save"
                          disabled={!draft.trim()}><Icon name="save" /></button>
                        <button type="button" className="icon-button" aria-label="Cancel" title="Cancel" onClick={() => {
                          setRow(null);
                          focus(`[data-player="${entry.id}"] .player-choice`);
                        }}><Icon name="cancel" /></button>
                      </div>
                    </form>
                  ) : row?.id === entry.id && row.mode === 'color' ? (
                    <form className="player-color" onSubmit={(event) => submitColor(event, entry)}>
                      <p>Headband color for {entry.name}</p>
                      <HeadbandChooser label={`Headband color for ${entry.name}`} value={editLook}
                        onChange={(look) => { if (look !== undefined) setEditLook(look); }} />
                      <div className="player-row-actions">
                        <button type="submit" className="primary icon-button" aria-label="Save headband" title="Save headband">
                          <Icon name="save" />
                        </button>
                        <button type="button" className="icon-button" aria-label="Cancel headband change" title="Cancel headband change"
                          onClick={() => closeColor(entry.id)}><Icon name="cancel" /></button>
                      </div>
                    </form>
                  ) : row?.id === entry.id && row.mode === 'remove' ? (
                    <div className="player-confirm" role="group" aria-labelledby={`remove-${entry.id}`}>
                      <p id={`remove-${entry.id}`} tabIndex={-1}>
                        Remove {entry.name}? {entry.name}'s times and stats on this device will be erased.
                      </p>
                      <div className="player-row-actions">
                        <button type="button" className="danger icon-button" aria-label={`Remove ${entry.name}`}
                          title={`Remove ${entry.name}`} onClick={() => confirmRemove(entry)}><Icon name="remove" /></button>
                        <button type="button" className="icon-button" aria-label={`Keep ${entry.name}`} title={`Keep ${entry.name}`}
                          onClick={() => {
                            cancelRemoval();
                            setRow(null);
                            focus(`[data-player="${entry.id}"] .player-choice`);
                          }}><Icon name="cancel" /></button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button type="button" className="player-choice" aria-pressed={entry.id === player?.id}
                        onClick={() => choose(entry.id)}>
                        <PlayerBadge player={entry} />
                        <span><PlayerName player={entry} /></span>
                      </button>
                      <div className="player-row-actions">
                        <button type="button" className="icon-button player-color-trigger" aria-label={`Change headband color for ${entry.name}`}
                          title={`Change headband color for ${entry.name}`} onClick={() => {
                            cancelRemoval();
                            setRow({ id: entry.id, mode: 'color' });
                            setEditLook(entry.look);
                            setNotice('');
                            focus(`[data-player="${entry.id}"] input:checked`);
                          }}><Icon name="color" /></button>
                        <button type="button" className="icon-button" aria-label={`Edit ${entry.name}`}
                          title={`Edit ${entry.name}`} onClick={() => {
                            cancelRemoval();
                            setRow({ id: entry.id, mode: 'edit' });
                            setDraft(entry.name);
                            setEditGrade(entry.grade);
                            setNotice('');
                            focus(`[data-player="${entry.id}"] input`);
                          }}><Icon name="rename" /></button>
                        <button type="button" className="icon-button" aria-label={`Remove ${entry.name}`}
                          title={`Remove ${entry.name}`} onClick={() => {
                            cancelRemoval();
                            setRow({ id: entry.id, mode: 'remove' });
                            setNotice('');
                            focus(`#remove-${entry.id}`);
                          }}><Icon name="remove" /></button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {roster && players.length >= playerLimit && <p>This browser can keep up to {playerLimit} players.</p>}
          {roster && players.length < playerLimit && (pending ? (
            <div className="player-earlier" role="group" aria-labelledby="player-earlier">
              <p id="player-earlier" tabIndex={-1}>
                This browser has saved settings or times. Should {pending} keep them, or start fresh?
              </p>
              <div className="player-row-actions">
                <button type="button" onClick={() => create(pending, true)}>{pending} keeps saved data</button>
                <button type="button" onClick={() => create(pending, false)}>{pending} starts fresh</button>
                <button type="button" className="icon-button" aria-label="Cancel" title="Cancel" onClick={() => {
                  setPending(null);
                  focus('.player-add input');
                }}><Icon name="cancel" /></button>
              </div>
            </div>
          ) : (
            <div className="player-add">
              {players.length === 0 ? (
                <h3 id="player-add-heading"><Icon name="addPlayer" /><span>Add a player</span></h3>
              ) : (
                <button type="button" className="player-add-trigger" id="player-add-heading"
                  aria-expanded={addOpen} aria-controls="player-add-form" onClick={() => {
                    setAddOpen(!addOpen);
                    if (!addOpen) focus('.player-add input');
                  }}>
                  <Icon name="addPlayer" /><span>Add a player</span>
                </button>
              )}
              <form className="player-type" id="player-add-form" aria-labelledby="player-add-heading"
                hidden={players.length > 0 && !addOpen} onSubmit={submitTyped}>
                <label>
                  <span>Player name</span>
                  <input value={typed} maxLength={nameLimit} autoComplete="off" spellCheck={false}
                    aria-invalid={invalidName || undefined}
                    aria-describedby={invalidName ? 'player-name-error player-privacy' : 'player-privacy'}
                    onChange={(event) => setTyped(event.target.value)} />
                </label>
                <button type="submit" className="primary player-add-submit" disabled={!canAdd}>
                  <Icon name="add" /><span>Add player</span>
                </button>
                {invalidName && <p className="player-name-error" id="player-name-error" role="alert">Enter at least one non-space character.</p>}
                <GradePicker className="player-add-grade" value={grade} onChange={setGrade} />
                <details className="player-add-color">
                  <summary>Headband color</summary>
                  <HeadbandChooser label="New player headband color" value={newLook} onChange={setNewLook}
                    automatic={nextPlayerLook(players)} />
                </details>
              </form>
            </div>
          ))}
          <p className="player-privacy" id="player-privacy">Players and their times stay on this device.</p>
        </>)}
        <p className="player-notice" role="status">{notice}</p>
      </dialog>
      <p className={`player-status${status.shown ? '' : ' visually-hidden'}`} role="status">{status.text}</p>
    </>
  );
}
