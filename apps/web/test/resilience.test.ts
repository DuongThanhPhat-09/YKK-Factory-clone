// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isMissingPart, mayReload } from '../src/reload';
import { readSaved, save } from '../src/store/saved';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});
const refused = () => {
  throw new DOMException('Access is denied for this document.', 'SecurityError');
};

describe('choices kept in the browser', () => {
  it('are read back', () => {
    save('twin.x', 'HIGH');
    expect(readSaved('twin.x')).toBe('HIGH');
  });
  it('do without a browser that keeps nothing', () => {
    vi.stubGlobal('localStorage', { getItem: refused, setItem: refused });
    expect(() => save('twin.x', 'HIGH')).not.toThrow();
    expect(readSaved('twin.x')).toBeNull();
  });
  it('do not stop the page from loading where storage is refused', async () => {
    vi.stubGlobal('localStorage', { getItem: refused, setItem: refused });
    vi.resetModules();
    const { useUi } = await import('../src/store/ui');
    const { useAudio } = await import('../src/store/audio');
    expect(useUi.getState().quality).toBe('MEDIUM');
    expect(useAudio.getState().volume).toBe(0.5);
    useUi.getState().setQuality('LOW');
    expect(useUi.getState().quality).toBe('LOW');
  });
});

describe('a page older than what is online', () => {
  it('knows a missing part in the words of each browser', () => {
    for (const said of [
      'Failed to fetch dynamically imported module: https://x/assets/Processes-1.js',
      'error loading dynamically imported module: https://x/assets/Processes-1.js',
      'Importing a module script failed.',
      'Unable to preload CSS for /assets/a.css',
    ])
      expect(isMissingPart(new Error(said))).toBe(true);
    expect(isMissingPart(new Error('x is not a function'))).toBe(false);
    expect(isMissingPart('text')).toBe(false);
  });
  it('is loaded again by itself once, not over and over', () => {
    expect(mayReload(1_000_000)).toBe(true);
    expect(mayReload(1_030_000)).toBe(false);
    expect(mayReload(1_061_000)).toBe(true);
  });
  it('is not loaded again by itself where that cannot be remembered', () => {
    vi.stubGlobal('sessionStorage', { getItem: refused, setItem: refused });
    expect(mayReload()).toBe(false);
  });
});
