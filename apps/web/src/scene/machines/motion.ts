import type { V3 } from '../kit';
import type { Keyframe } from './types';

/*
 * Reusable machine movements. Every one is a pure function of how far a cycle has got (0..1), measured from a fixed
 * rest pose. Nothing accumulates from frame to frame, so a part cannot drift, whatever the frame rate, the simulation
 * speed or the number of pauses and faults. Where the cycle stands comes from the job progress the simulation reports.
 */

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Position inside a cycle. */
export const phaseOf = (cycles: number): number => cycles - Math.floor(cycles);
/** Starts and ends at rest. */
export const ease = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
/** Eased share of the window from `a` to `b` that has passed. */
export const during = (p: number, a: number, b: number): number => ease((p - a) / (b - a));

/** When things happen in a press cycle: the tool goes down, stays, goes up; only then does the work move on. */
export const PRESS = { start: 0.1, bottom: 0.36, lift: 0.48, top: 0.74, feed: 0.76 } as const;

/** Linear actuator of a press: 0 at the upper limit, 1 at the lower one. Never outside. */
export function pressStroke(p: number): number {
  if (p < PRESS.lift) return during(p, PRESS.start, PRESS.bottom);
  return 1 - during(p, PRESS.lift, PRESS.top);
}

/** Conveyors and dials advance one place while the tool is clear. */
export const feedStep = (p: number): number => during(p, PRESS.feed, 1);

/** Turning speed of a roller of radius `r` that carries a web moving at `v`: they do not slip. */
export const rollerSpeed = (v: number, r: number) => v / r;

/** Rotating shaft. */
export const shaftAngle = (time: number, speed: number): number => (time * speed) % (Math.PI * 2);

/** Dial with `steps` places that turns one place per cycle. */
export const dialAngle = (cycles: number, steps: number): number =>
  (((Math.floor(cycles) % steps) + feedStep(phaseOf(cycles))) * Math.PI * 2) / steps;

/** Point on a path of several axes: where to be, and when. Times run from 0 to 1. */
export interface Key {
  t: number;
  at: V3;
}
/** Actuator with several stops. It comes to rest at each. */
export function trackAt(keys: readonly Key[], p: number, out: V3): V3 {
  let i = 1;
  while (i < keys.length - 1 && p > keys[i]!.t) i++;
  const a = keys[i - 1]!;
  const b = keys[i]!;
  const u = during(p, a.t, b.t);
  for (let k = 0; k < 3; k++) out[k as 0 | 1 | 2] = a.at[k]! + (b.at[k]! - a.at[k]!) * u;
  return out;
}

/** Pose of a keyed part. */
export interface KeyPose {
  at: V3;
  angle: number;
  show: boolean;
}
/** Where a keyed part is at `p` in its cycle. Before the first key it is at the first, after the last at the last. */
export function keyPose(keys: readonly Keyframe[], p: number, out: KeyPose): KeyPose {
  let i = 1;
  while (i < keys.length - 1 && p > keys[i]!.t) i++;
  const a = keys[i - 1]!;
  const b = keys[Math.min(i, keys.length - 1)]!;
  const u = b === a ? 0 : during(p, a.t, b.t);
  for (let k = 0; k < 3; k++) {
    const from = a.at?.[k] ?? 0;
    out.at[k as 0 | 1 | 2] = from + ((b.at?.[k] ?? 0) - from) * u;
  }
  out.angle = (a.angle ?? 0) + ((b.angle ?? 0) - (a.angle ?? 0)) * u;
  out.show = (p >= b.t ? b.show : a.show) ?? true;
  return out;
}

/**
 * Angle of a shaft that turns `turns` times between `from` and `to` of every cycle, easing in and out like the
 * stepped conveyors it drives, and stands still for the rest of the cycle. Only the fraction of a turn is kept.
 */
export function turnAngle(cycles: number, turns: number, from: number, to: number): number {
  const done = (Math.floor(cycles) * turns) % 1;
  return (done + turns * during(phaseOf(cycles), from, to)) * Math.PI * 2;
}
