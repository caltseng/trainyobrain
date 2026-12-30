export function focusGameControl(control: HTMLElement | null | undefined) {
  control?.focus({ preventScroll: true });
  control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function isInGameViewport(control: HTMLElement | null | undefined): control is HTMLElement {
  if (!control) return false;
  const { top, right, bottom, left, width, height } = control.getBoundingClientRect();
  return width > 0 && height > 0 && top >= 0 && bottom <= window.innerHeight
    && left >= 0 && right <= document.documentElement.clientWidth;
}

export function focusVisibleGameControl(group: HTMLElement | null, from = group) {
  if (!group || !from || document.activeElement !== from) return;
  const control = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([aria-disabled="true"])'))
    .find(isInGameViewport);
  control?.focus({ preventScroll: true });
}
