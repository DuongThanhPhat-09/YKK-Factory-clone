/**
 * Choices kept in this browser. A browser can refuse to keep anything, for instance with cookies blocked, and then
 * throws at the first touch of localStorage. The page works without: choices last until it is closed.
 */
export function readSaved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not kept.
  }
}
