export function focusGameControl(control: HTMLElement | null | undefined) {
  control?.focus({ preventScroll: true });
  control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function isInGameViewport(control: HTMLElement | null | undefined): control is HTMLElement {
  if (!control) return false;
  const { top, right, bottom, left, width, height } = control.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft ?? 0;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportRight = viewportLeft + (viewport?.width ?? document.documentElement.clientWidth);
  const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
  return width > 0 && height > 0 && top >= viewportTop && bottom <= viewportBottom
    && left >= viewportLeft && right <= viewportRight;
}

export function focusVisibleGameControl(group: HTMLElement | null, from = group) {
  if (!group || !from || document.activeElement !== from) return;
  const control = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([aria-disabled="true"])'))
    .find(isInGameViewport);
  control?.focus({ preventScroll: true });
}
