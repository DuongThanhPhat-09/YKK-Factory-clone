import { create } from 'zustand';

/** The guided tour. `stop` counts from 0. The camera itself is moved by scene/camera/TourCamera. */
export interface TourStore {
  state: 'off' | 'running' | 'paused';
  stop: number;
  start: () => void;
  pause: () => void;
  resume: () => void;
  end: () => void;
}

export const useTour = create<TourStore>((set) => ({
  state: 'off',
  stop: 0,
  start: () => set((s) => (s.state === 'off' ? { state: 'running', stop: 0 } : s)),
  pause: () => set((s) => (s.state === 'running' ? { state: 'paused' } : s)),
  resume: () => set((s) => (s.state === 'paused' ? { state: 'running' } : s)),
  end: () => set((s) => (s.state === 'off' ? s : { state: 'off' })),
}));
