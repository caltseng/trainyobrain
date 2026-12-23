import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import type { Game } from './game.ts';
import { NumberPicker } from './NumberPicker.tsx';

interface Props {
  game: Game;
  size: number;
  hint: readonly number[];
  latest: readonly { index: number }[];
  boardRef: RefObject<HTMLDivElement | null>;
  onSelect: (index: number) => void;
}

export function Board({ game, size, hint, latest, boardRef, onSelect }: Props) {
  const [cursor, setCursor] = useState(0);
  const [notes, setNotes] = useState<Record<string, number | null>>({});
  const [openNote, setActiveNote] = useState<string | null>(null);
  const finished = game.phase === 'finished';
  const activeNote = finished ? null : openNote;
  const noteTriggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const previousActiveNote = useRef<string | null>(null);
  const active = game.tiles[cursor] != null ? cursor : game.tiles.findIndex((tile) => tile !== null);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: size, ArrowUp: -size }[event.key];
    if (!step) return;
    event.preventDefault();
    for (let offset = step; Math.abs(offset) < game.tiles.length; offset += step) {
      const next = (index + offset + game.tiles.length) % game.tiles.length;
      if (game.tiles[next] !== null) {
        boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${next}"]`)?.focus();
        return;
      }
    }
  }

  useLayoutEffect(() => {
    if (activeNote) {
      boardRef.current?.querySelector<HTMLDivElement>('.sum-note-popover [role="spinbutton"]')?.focus({ preventScroll: true });
    } else if (!finished && previousActiveNote.current) {
      noteTriggers.current[previousActiveNote.current]?.focus({ preventScroll: true });
    }
    previousActiveNote.current = activeNote;
  }, [activeNote, boardRef, finished]);

  const activeNoteLabel = activeNote
    ? `${activeNote.split('-')[0]} ${Number(activeNote.split('-')[1]) + 1} sum`
    : '';

  return (
    <div
      className="board grid-sum-board"
      role="group"
      aria-label="Number board"
      tabIndex={-1}
      style={{ '--columns': size } as CSSProperties}
      ref={boardRef}
    >
      {game.tiles.map((value, index) => {
        if (value === null) {
          const groupIndex = game.groups.findIndex((group) => group.some((tile) => tile.index === index));
          const tile = game.groups[groupIndex].find((tile) => tile.index === index)!;
          return (
            <button
              type="button"
              key={index}
              disabled
              data-group={groupIndex + 1}
              data-color={groupIndex % 4}
              aria-label={`${tile.value}, used in group ${groupIndex + 1}`}
              className={`tile used${latest.some((tile) => tile.index === index) ? ' collected' : ''}`}
            >
              {tile.value}
              <small>G{groupIndex + 1}</small>
            </button>
          );
        }
        if (finished)
          return (
            <div key={index} className="tile remainder" aria-label={`${value}, unused`}>
              {value}
            </div>
          );
        const hinted = hint.includes(index);
        return (
          <button
            type="button"
            className="tile"
            key={index}
            data-tile={index}
            data-hinted={hinted}
            aria-label={`${value}, row ${Math.floor(index / size) + 1}, column ${(index % size) + 1}${hinted ? ', hint' : ''}`}
            aria-pressed={game.selected.includes(index)}
            tabIndex={active === index ? 0 : -1}
            onFocus={() => setCursor(index)}
            onKeyDown={(event) => move(event, index)}
            onClick={() => onSelect(index)}
          >
            {value}
          </button>
        );
      })}
      {['Row', 'Column'].flatMap((axis) =>
        Array.from({ length: size }, (_, index) => (
          <div
            key={`${axis}-${index}`}
            className="sum-note-picker"
            data-axis={axis.toLowerCase()}
            style={
              axis === 'Row' ? { gridRow: index + 1, gridColumn: -2 } : { gridRow: size + 1, gridColumn: index + 1 }
            }
          >
            <button
              type="button"
              className="sum-note"
              aria-label={`${axis} ${index + 1} sum`}
              aria-describedby={`sum-note-${axis}-${index}`}
              aria-expanded={activeNote === `${axis}-${index}`}
              disabled={finished}
              ref={(element) => {
                noteTriggers.current[`${axis}-${index}`] = element;
              }}
              onClick={() => setActiveNote(activeNote === `${axis}-${index}` ? null : `${axis}-${index}`)}
            >
              <span aria-hidden="true">{notes[`${axis}-${index}`] ?? '\u00a0'}</span>
            </button>
            <span id={`sum-note-${axis}-${index}`} className="number-picker-live" aria-live="polite">
              {notes[`${axis}-${index}`] === null || notes[`${axis}-${index}`] === undefined
                ? 'Blank'
                : `Note ${notes[`${axis}-${index}`]}`}
            </span>
          </div>
        )),
      )}
      {activeNote && (
        <div
          className="sum-note-popover"
          role="dialog"
          aria-label={`${activeNoteLabel} picker`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setActiveNote(null);
          }}
        >
          <NumberPicker
            label={activeNoteLabel}
            min={0}
            max={99}
            value={notes[activeNote] ?? 0}
            onChange={(value) => setNotes((current) => ({ ...current, [activeNote]: value }))}
          />
          <div className="sum-note-actions">
            {notes[activeNote] == null && (
              <button type="button" onClick={() => setNotes((current) => ({ ...current, [activeNote]: 0 }))}>Set note</button>
            )}
            {notes[activeNote] != null && (
              <button type="button" onClick={() => setNotes((current) => ({ ...current, [activeNote]: null }))}>Clear note</button>
            )}
            <button type="button" onClick={() => setActiveNote(null)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
