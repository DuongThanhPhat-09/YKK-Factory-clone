/**
 * Lays the last picture over the new one and lets it fade, when one floor takes the place of another in the same
 * building. It fades by itself: nothing is drawn twice.
 */
export const dissolve: { el: HTMLCanvasElement | null } = { el: null };
export const DISSOLVE_S = 0.3;

/** Keeps the picture that has just been drawn. To be called before the browser shows it. */
export function hold(picture: HTMLCanvasElement): void {
  const { el } = dissolve;
  if (!el) return;
  if (el.width !== picture.width || el.height !== picture.height) {
    el.width = picture.width;
    el.height = picture.height;
  }
  el.getContext('2d')!.drawImage(picture, 0, 0);
  el.style.transition = 'none';
  el.style.opacity = '1';
}

/** Fades it out. */
export function letGo(): void {
  const { el } = dissolve;
  if (!el) return;
  el.style.transition = `opacity ${DISSOLVE_S}s ease-in-out`;
  el.style.opacity = '0';
}
