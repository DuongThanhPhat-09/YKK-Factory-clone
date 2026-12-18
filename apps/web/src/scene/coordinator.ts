import type * as THREE from 'three';
import type { Phase } from '../store/stage';

/*
 * Who may get things ready between two pictures, and for how long. Floors (see floors/Floors) and graphics quality
 * (see QualityStage) are prepared a little at a time, each by its own workshop. Left to themselves, both could work in
 * the same picture, and both hand shaders to the graphics driver, which compiles them one after another: a shader the
 * picture needed at once then waited behind fifty others, for 170 to 250 ms. So they take turns, in this order:
 *
 * 1. the picture itself, and the camera while it moves: nothing is prepared then;
 * 2. a floor somebody is waiting for;
 * 3. a change of graphics quality;
 * 4. everything else, in the background.
 *
 * When pictures are slow already, each gets less. And whoever compiles waits while the driver still has more than a
 * few shaders on hand, so that one the picture needs suddenly never queues behind many.
 */

/** Milliseconds of one picture: for a floor being waited for, a change of quality, and background work. */
export const BUDGET = { floor: 14, quality: 4, background: 4 };
/** A picture this slow, in milliseconds, means the browser is busy: preparing gets half. */
export const BUSY_MS = 34;
/** Shaders the driver may have to compile at one time. */
export const IN_FLIGHT = 8;

export type Asker = 'floor' | 'quality';

export interface Moment {
  /** Where the change of floor stands. */
  phase: Phase;
  /** Whether a change of graphics quality is being prepared. */
  quality: boolean;
  /** How long the last picture took, in milliseconds. */
  frameMs: number;
}

/** What the change of quality under way says about itself. */
export const preparing = { quality: false };

/** Milliseconds `asker` may work in this picture. */
export function budgetFor(asker: Asker, m: Moment): number {
  if (m.phase === 'TRANSITIONING') return 0;
  const busy = m.frameMs > BUSY_MS ? 0.5 : 1;
  if (m.phase === 'PREPARING') return asker === 'floor' ? BUDGET.floor : 0;
  if (asker === 'quality') return BUDGET.quality * busy;
  return m.quality ? 0 : BUDGET.background * busy;
}

interface Linking {
  isReady?: () => boolean;
}

const counted = { frame: -1, gl: null as THREE.WebGLRenderer | null, n: 0 };
/**
 * Shaders the driver has been given and not finished. Asking the driver is not free, so it is asked once a picture
 * (`frame` counts them); what is asked for meanwhile is counted with it.
 */
export function inFlight(gl: THREE.WebGLRenderer, frame = gl.info?.render?.frame): number {
  if (frame === undefined || counted.gl !== gl || counted.frame !== frame) {
    let n = 0;
    for (const p of (gl.info?.programs ?? []) as unknown as Linking[]) if (p.isReady && !p.isReady()) n++;
    Object.assign(counted, { frame: frame ?? -1, gl, n });
  }
  return counted.n;
}

/** Counts a shader just handed to the driver, until the next picture asks it again. */
export function handed(gl: THREE.WebGLRenderer): void {
  if (counted.gl === gl) counted.n++;
}
