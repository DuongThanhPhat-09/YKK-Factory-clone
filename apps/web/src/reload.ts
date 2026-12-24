/**
 * A page left open while a new version is put online asks for files that are no longer there. A browser remembers that
 * such a file failed, so only loading the page again helps. That happens by itself, but not over and over: when the
 * file is missing for another reason, the message with its button stays.
 */
const KEY = 'twin.reloaded';
const AGAIN_MS = 60_000;

/** Whether an error says that a part of the page could not be fetched. Each browser has its own words. */
export const isMissingPart = (error: unknown): boolean =>
  error instanceof Error &&
  /dynamically imported module|importing a module script failed|unable to preload/i.test(error.message);

/** Whether the page may be loaded again by itself now, which it then counts as having been. */
export function mayReload(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (now - last < AGAIN_MS) return false;
    sessionStorage.setItem(KEY, String(now));
    return true;
  } catch {
    // Without a memory of the last time it could go on for ever.
    return false;
  }
}

/** Loads the page again when a part of it is gone. */
export function reloadWhenStale(): void {
  window.addEventListener('vite:preloadError', (e) => {
    if (!mayReload()) return;
    e.preventDefault();
    location.reload();
  });
}
