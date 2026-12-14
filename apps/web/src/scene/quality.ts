import { create } from 'zustand';

/** How far the picture has been simplified to keep it smooth: 0 not at all, up to 3. Read in the render loop. */
export const degraded = { level: 0 };
export const useDegraded = create<{ level: number }>(() => ({ level: 0 }));

export const LEVELS = 3;
