export function focusGameControl(control: HTMLElement | null | undefined) {
  control?.focus({ preventScroll: true });
  control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function isInGameViewport(control: HTMLElement | null | undefined): control is HTMLElement {
  if (!control) return false;
  const { top, bottom } = control.getBoundingClientRect();
  return top >= 0 && bottom <= window.innerHeight;
}

export function focusVisibleGameControl(group: HTMLElement | null) {
  if (!group || document.activeElement !== group) return;
  const control = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).find(isInGameViewport);
  control?.focus({ preventScroll: true });
}
