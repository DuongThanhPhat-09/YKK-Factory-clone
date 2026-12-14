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
}));
