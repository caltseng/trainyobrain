import { useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import type { Game } from './game.ts';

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
  const active = game.tiles[cursor] != null ? cursor : game.tiles.findIndex((tile) => tile !== null);
  const playing = game.phase === 'grouping';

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
        if (!playing)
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
          <input
            key={`${axis}-${index}`}
            className="sum-note"
            style={
              axis === 'Row' ? { gridRow: index + 1, gridColumn: -2 } : { gridRow: size + 1, gridColumn: index + 1 }
            }
            aria-label={`${axis} ${index + 1} sum`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            disabled={game.phase === 'finished'}
          />
        )),
      )}
    </div>
  );
}
