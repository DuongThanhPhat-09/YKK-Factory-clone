import { create } from 'zustand';

/** A short confirmation over the 3D view, such as "Machine paused". It goes by itself; there is nothing to close. */
export const useNotice = create<{ text: string | null; seq: number }>(() => ({ text: null, seq: 0 }));

export const NOTICE_MS = 2200;
let timer: ReturnType<typeof setTimeout> | undefined;

export function say(text: string): void {
  clearTimeout(timer);
  useNotice.setState((s) => ({ text, seq: s.seq + 1 }));
  timer = setTimeout(() => useNotice.setState({ text: null }), NOTICE_MS);
}
