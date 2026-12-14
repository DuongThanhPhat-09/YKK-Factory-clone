import { create } from 'zustand';

/** How far the picture has been simplified to keep it smooth: 0 not at all, up to 3. Read in the render loop. */
export const degraded = { level: 0 };
export const useDegraded = create<{ level: number }>(() => ({ level: 0 }));

export const LEVELS = 3;
/**
 * Pictures a second below which something is left out, and above which it comes back. A browser that saves power draws
 * 30, and that is not slow.
 */
export const SLOW_FPS = 27;
export const FAST_FPS = 50;
/** Time over which speed is averaged, in seconds, and how many of these in a row it takes to change anything. */
export const WINDOW_S = 2;
const SLOW_WINDOWS = 3;
const FAST_WINDOWS = 6;
/** A single longer wait is the browser doing something else, such as building up a floor: it does not count. */
const HITCH_S = 0.25;
/** After a change the picture settles for this long before it is judged again. */
const SETTLE_S = 2;
