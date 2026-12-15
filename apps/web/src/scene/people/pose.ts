import { newSpot, PERSON_BODY, type PersonStep, stepPose } from '@twin/shared';
import { carrying, handling, idling, inspecting, packing, packingAtRest, resting } from './acts';
import type { Anchor } from './anchors';
import { turning, walkedTo, walking } from './gait';
import {
  changeOver,
  clamp,
  ease,
  type Figure,
  HOLD,
  newFigure,
  newStance,
  solve,
  type Stance,
  upright,
} from './rig';
import { SECONDS } from './time';

export { CARTON } from './acts';
export { footAt, gaitOf, slowed } from './gait';
export { BODY, type BoneName, BONES, BOX, type Figure, newFigure, restOf } from './rig';
export { SECONDS } from './time';

/*
 * How somebody holds themselves at a moment, worked out from what they are doing and since when, and from how far they
 * have walked. Nothing is kept from frame to frame: the same moment always looks the same, it stands still when the
 * simulation is paused, and at a higher speed it simply goes faster. Feet are put down at places on the way and stay
 * there until they are lifted, so they never slide.
 */

/** What comes before and after, and what there is to look at. All of it can be left out. */
export interface Around {
  prev?: PersonStep | null;
  next?: PersonStep | null;
  anchor?: Anchor | null;
  /** Whether a round of packing has a product (see Supply). Without it, every round has one. */
  supplied?: (step: PersonStep, round: number) => boolean;
}
const alone: Around = {};
const AHEAD: Anchor = { edge: 0.65, x: 1.6, y: 1.2, z: 0 };

/** Seconds in which one thing goes over into the next. */
export const BLEND_S = 0.28;

const root = newSpot();
const stance = newStance();
const earlier = newStance();
const aside = newFigure();
const before: Around = {};

/** The stance of somebody who does `step`, and where they are. */
function stanceOf(step: PersonStep, t: number, seed: number, around: Around, out: Figure, st: Stance): void {
  upright(st);
  const carries = step.box === null;
  out.held = carries;
  out.box.set(HOLD.x, HOLD.y, 0);
  packingAtRest(out);
  if (step.kind === 'drive') {
    const s = walkedTo(step, t, root);
    const { next } = around;
    walking(st, step, t, seed, root, s, next?.kind === 'turn' ? next : null);
    if (carries) carrying(st, out, true);
    return;
  }
  stepPose(step, t, PERSON_BODY, root);
  if (step.kind === 'turn') turning(st, step, t, root.heading);
  else {
    const x = Math.max(0, (t - step.t0) * SECONDS);
    const all = (step.t1 - step.t0) * SECONDS;
    const u = clamp(x / all);
    if (step.do === 'PICK') handling(st, out, u, false);
    else if (step.do === 'PLACE') return handling(st, out, u, true);
    else if (x < all) {
      if (step.do === 'INSPECT') inspecting(st, x, all, seed, around.anchor ?? AHEAD);
      else if (step.do === 'PACK') {
        const { supplied } = around;
        packing(st, out, x, all, supplied && ((r) => supplied(step, r)));
      } else if (step.do === 'REST') resting(st, x, all, seed);
      else if (!carries) idling(st, x, all, seed);
    }
  }
  if (carries) carrying(st, out, false);
}

/** How somebody holds themselves at a time, while they do `step`. `seed` makes people differ a little. */
export function figureAt(
  step: PersonStep,
  t: number,
  seed: number,
  out: Figure,
  around: Around = alone,
): Figure {
  const { prev } = around;
  const since = (t - step.t0) * SECONDS;
  const blends = prev && prev !== step && since >= 0 && since < BLEND_S;
  if (blends) {
    before.next = step;
    stanceOf(prev, prev.t1, seed, before, aside, earlier);
  }
  stanceOf(step, t, seed, around, out, stance);
  if (blends) changeOver(earlier, stance, ease(since / BLEND_S));
  out.x = root.x;
  out.y = root.y;
  out.z = root.z;
  out.heading = root.heading;
  // Breathing.
  const breath = Math.sin(t * SECONDS * 1.6 + seed);
  stance.lean += 0.007 * breath;
  stance.headPitch -= 0.004 * breath;
  for (const a of stance.arms) a.out += 0.012 * breath;
  solve(stance, out);
  const c = Math.cos(root.heading);
  const s = Math.sin(root.heading);
  for (let i = 0; i < 2; i++) {
    const f = stance.feet[i]!;
    const o = out.feet[i]!;
    o.x = root.x + f.x * c - f.z * s;
    o.z = root.z + f.x * s + f.z * c;
    o.y = f.y;
    o.down = f.down;
  }
  return out;
}
