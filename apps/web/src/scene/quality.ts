import { create } from 'zustand';

/** How far the picture has been simplified to keep it smooth: 0 not at all, up to 3. Read in the render loop. */
export const degraded = { level: 0 };
/**
 * `bare` is the last level as it is drawn: without shadows, which takes other shaders. It follows `level` once those
 * are ready (see QualityStage).
 */
export const useDegraded = create<{ level: number; bare: boolean }>(() => ({ level: 0, bare: false }));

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

/**
 * Decides from the average time per picture how much to leave out. One slow picture changes nothing: it takes several
 * seconds below the limit to leave something out, and longer above it to bring that back. If it turns out to be needed
 * again soon after, the next attempt waits twice as long, so that the picture does not go back and forth.
 */
export class Adaptive {
  level = 0;
  private time = 0;
  private frames = 0;
  private settle = SETTLE_S;
  private slow = 0;
  private fast = 0;
  private patience = FAST_WINDOWS;
  private raised = Infinity;

  /** Takes in one picture that took `dt` seconds, and says whether the level has changed. */
  feed(dt: number): boolean {
    this.raised += dt;
    if (!(dt > 0) || dt > HITCH_S) return false;
    if (this.settle > 0) {
      this.settle -= dt;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW_S) return false;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    this.slow = fps < SLOW_FPS ? this.slow + 1 : 0;
    this.fast = fps > FAST_FPS ? this.fast + 1 : 0;
    if (this.slow >= SLOW_WINDOWS && this.level < LEVELS) {
      if (this.raised < 60) this.patience = Math.min(this.patience * 2, 96);
      return this.change(1);
    }
    if (this.fast >= this.patience && this.level > 0) {
      this.raised = 0;
      return this.change(-1);
    }
    return false;
  }

  /** Back to the full picture of the chosen quality. */
  reset(): void {
    this.level = this.time = this.frames = this.slow = this.fast = 0;
    this.settle = SETTLE_S;
    this.patience = FAST_WINDOWS;
    this.raised = Infinity;
  }

  private change(by: 1 | -1): boolean {
    this.level += by;
    this.slow = this.fast = 0;
    this.settle = SETTLE_S;
    return true;
  }
}

/** Pictures between two updates of the shadows. At the last level there are none. */
export const shadowEvery = (level: number): number => [2, 4, 8, 8][level]!;
/** How much nearer simplified machines and people begin. */
export const nearer = (level: number): number => [1, 1, 1.6, 2.2][level]!;
/** Whether the fans stand still. */
export const still = (level: number): boolean => level >= 1;
