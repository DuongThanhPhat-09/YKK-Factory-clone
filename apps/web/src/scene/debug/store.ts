import { create } from 'zustand';

/** Development only, with ?debug in the address. The production build contains none of it. */
export const DEBUG = import.meta.env.DEV && new URLSearchParams(location.search).has('debug');

export const LAYERS = {
  pivots: { label: 'Machine pivots', color: '#ffd43b' },
  axes: { label: 'Local axes (x red, y green, z blue)', color: '#ff6b6b' },
  boxes: { label: 'Bounding boxes', color: '#4dd2ff' },
  waypoints: { label: 'Transport waypoints', color: '#f783ac' },
  paths: { label: 'Navigation paths', color: '#69db7c' },
  elevation: { label: 'Floor elevation and obstacles', color: '#9775fa' },
  vehicles: { label: 'Vehicle collision bounds', color: '#ffa94d' },
  strokes: { label: 'Press stroke limits', color: '#ff4dd8' },
  doors: { label: 'Doors: frames, openings, clearance, sensors', color: '#38d9a9' },
} as const;
export type Layer = keyof typeof LAYERS;

interface DebugStore {
  on: Record<Layer, boolean>;
  toggle: (l: Layer) => void;
  /** A door drawn held at an opening, to inspect it. Drawing only: the simulation is not touched. */
  doorHold: { id: string; open: number } | null;
  holdDoor: (hold: { id: string; open: number } | null) => void;
}
export const useDebug = create<DebugStore>((set) => ({
  on: Object.fromEntries(Object.keys(LAYERS).map((l) => [l, false])) as Record<Layer, boolean>,
  toggle: (l) => set((s) => ({ on: { ...s.on, [l]: !s.on[l] } })),
  doorHold: null,
  holdDoor: (doorHold) => set({ doorHold }),
}));
