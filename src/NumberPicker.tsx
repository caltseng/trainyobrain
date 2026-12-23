import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';

const places = ['ones', 'tens', 'hundreds', 'thousands'];

interface Props {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  onUse?: () => void;
  labelledBy?: string;
  disabled?: boolean;
}

export function NumberPicker({ label, min, max, value, onChange, onUse, labelledBy, disabled = false }: Props) {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max || !Number.isSafeInteger(value)) {
    throw new Error(`Invalid number picker range or value for ${label}.`);
  }

  const descriptionId = useId();
  const digitCount = String(max).length;
  const wheels = useRef<Array<HTMLDivElement | null>>([]);
  const pointer = useRef<{ id: number; y: number; at: number } | null>(null);
  const suppressClick = useRef(false);
  const digits = String(value).padStart(digitCount, '0').slice(-digitCount);

  function setDigit(position: number, nextDigit: number) {
    const power = 10 ** (digitCount - position - 1);
    const currentDigit = Number(digits[position]);
    onChange(value + (nextDigit - currentDigit) * power);
  }

  function stepDigit(position: number, amount: number, steps = 1) {
    let nextValue = value;
    for (let step = 0; step < steps; step++) {
      const currentDigits = String(nextValue).padStart(digitCount, '0').slice(-digitCount);
      const digit = Number(currentDigits[position]);
      const nextDigit = (digit + amount + 10) % 10;
      const candidate = nextValue + (nextDigit - digit) * 10 ** (digitCount - position - 1);
      if (candidate < 0 || !Number.isSafeInteger(candidate)) break;
      nextValue = candidate;
    }
    if (nextValue !== value) onChange(nextValue);
  }

  function onWheelKeyDown(event: KeyboardEvent<HTMLDivElement>, position: number) {
    if (disabled) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      onUse?.();
      stepDigit(position, event.key === 'ArrowUp' ? 1 : -1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      wheels.current[position + (event.key === 'ArrowRight' ? 1 : -1)]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      onUse?.();
      setDigit(position, event.key === 'Home' ? 0 : 9);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onUse?.();
      stepDigit(position, 1);
    }
  }

  function onWheelPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    onUse?.();
    pointer.current = { id: event.pointerId, y: event.clientY, at: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onWheelPointerUp(event: PointerEvent<HTMLDivElement>, position: number) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    pointer.current = null;
    if (disabled) return;
    const distance = start.y - event.clientY;
    if (Math.abs(distance) < 8) return;
    // The browser can dispatch click after pointerup's microtasks have run.
    suppressClick.current = true;
    const elapsed = Math.max(1, performance.now() - start.at);
    const steps = Math.min(9, Math.max(1, Math.round(Math.abs(distance) / 22), Math.round((Math.abs(distance) / elapsed) * 8)));
    stepDigit(position, distance > 0 ? 1 : -1, steps);
  }

  return (
    <div className="number-picker" role="group" aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}>
      <span id={descriptionId} className="number-picker-live" aria-live="polite" aria-atomic="true">
        {label}: {value}
      </span>
      <div className="number-picker-wheels">
        {Array.from({ length: digitCount }, (_, position) => {
          const digit = Number(digits[position]);
          const place = places[digitCount - position - 1] ?? `${digitCount - position} digit`;
          return (
            <div
              key={place}
              className="number-wheel"
              role="spinbutton"
              aria-label={`${label} ${place} digit`}
              aria-valuemin={0}
              aria-valuemax={9}
              aria-valuenow={digit}
              aria-valuetext={`${digit}; ${label} ${value}`}
              aria-describedby={descriptionId}
              aria-invalid={value < min || value > max || undefined}
              aria-disabled={disabled || undefined}
              tabIndex={disabled ? -1 : 0}
              ref={(element) => {
                wheels.current[position] = element;
              }}
              onFocus={() => {
                if (!disabled) onUse?.();
              }}
              onKeyDown={(event) => onWheelKeyDown(event, position)}
              onPointerDown={onWheelPointerDown}
              onPointerUp={(event) => onWheelPointerUp(event, position)}
              onLostPointerCapture={(event) => {
                if (pointer.current?.id === event.pointerId) pointer.current = null;
              }}
              onClick={(event) => {
                if (disabled) return;
                if (suppressClick.current && event.detail > 0) {
                  suppressClick.current = false;
                  return;
                }
                onUse?.();
                const target = event.target instanceof Element
                  ? event.target.closest<HTMLElement>('[data-step]')?.dataset.step
                  : undefined;
                const wheelBounds = event.currentTarget.getBoundingClientRect();
                const clickedY = (event.clientY - wheelBounds.top) / wheelBounds.height;
                const amount = target ? Number(target) : clickedY < 1 / 3 ? -1 : 1;
                stepDigit(position, amount);
              }}
            >
              <span aria-hidden="true" className="number-wheel-neighbor" data-step="-1">{(digit + 9) % 10}</span>
              <span aria-hidden="true" className="number-wheel-current">{digit}</span>
              <span aria-hidden="true" className="number-wheel-neighbor" data-step="1">{(digit + 1) % 10}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
