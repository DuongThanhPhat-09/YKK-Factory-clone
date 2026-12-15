import {
  distanceAt,
  lengthOf,
  newSpot,
  PERSON_BODY,
  type PersonStep,
  type Point3,
  pose as onPath,
  smoothDistance,
  smoothStep,
  WALK_SPEED,
  wrapAngle,
} from '@twin/shared';
import { BODY, clamp, ease, mix, type Stance, TOES_OUT } from './rig';
import { glance, SECONDS } from './time';

/* Walking, and turning on the spot. Feet are put down at places on the way and stay there until they are lifted. */

/** Length of two steps. */
const STRIDE = 1.24;
/** Share of a stride for which a foot stays on the floor, before and after the body is over it. */
const STANCE = 0.29;
const LATERAL = BODY.hipZ;
/** How far the heel is up when a foot leaves the floor, and the toes when it comes down. */
const PUSH = 0.62;
const STRIKE = 0.28;

type Spot = ReturnType<typeof newSpot>;
const at = newSpot();

interface Gait {
  len: number;
  /** Steps on the way, and length of two. The last one ends where the way does. */
  n: number;
  stride: number;
}
export function gaitOf(len: number): Gait {
  const n = Math.max(1, Math.round(len / (STRIDE / 2)));
  return { len, n, stride: (2 * len) / n };
}
interface Step {
  from: number;
  to: number;
  u: number;
}
/** Where foot `f` is after `s` metres: on the floor at `from`, or on its way to `to`, and how far (0..1). */
export function footAt(g: Gait, f: 0 | 1, s: number, out: Step = { from: 0, to: 0, u: 0 }): Step {
  const half = g.stride / 2;
  // The step this foot took last. The feet take turns; both begin side by side.
  let i = 2 * Math.floor((s / half + 2 * STANCE - f) / 2) + f;
  i = clamp(i, f === 0 ? 0 : -1, g.n % 2 === f ? g.n : g.n + 1);
  const next = i + 2;
  out.from = clamp(i * half, 0, g.len);
  out.to = clamp(next * half, 0, g.len);
  out.u = 0;
  if (out.from >= g.len) return out;
  const lift = Math.max(0, i * half + STANCE * g.stride);
  const land = Math.min(g.len, next * half - STANCE * g.stride);
  if (land > lift) out.u = clamp((s - lift) / (land - lift));
  return out;
}

/** What is worth knowing about a way before it is walked. */
interface Way extends Gait {
  path: readonly Point3[];
  /** Where it turns, and by how much. */
  bends: { s: number; by: number }[];
}
const ways = new WeakMap<readonly Point3[], Way>();
function wayOf(path: readonly Point3[]): Way {
  let w = ways.get(path);
  if (w) return w;
  const bends: Way['bends'] = [];
  let s = 0;
  for (let i = 1; i + 1 < path.length; i++) {
    const [a, b, c] = [path[i - 1]!, path[i]!, path[i + 1]!];
    s += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const by = wrapAngle(Math.atan2(c[2] - b[2], c[0] - b[0]) - Math.atan2(b[2] - a[2], b[0] - a[0]));
    if (Math.abs(by) > 0.02) bends.push({ s, by: Math.abs(by) });
  }
  ways.set(path, (w = { ...gaitOf(lengthOf(path)), path, bends }));
  return w;
}

/** Share of the speed taken off in the middle of a right angle, and how far from it, in metres. */
const SLOWER = 0.32;
const NEAR = 0.55;
/**
 * How far somebody is who would be `s` metres along at an even pace: before a corner they are a little ahead and after
 * it a little behind, by less than a hand, and so they go round it more slowly. The timetable is not touched.
 */
export function slowed(w: Pick<Way, 'len' | 'bends'>, s: number): number {
  let by = 0;
  for (const b of w.bends) {
    const x = (s - b.s) / NEAR;
    if (Math.abs(x) < 3) by -= ((SLOWER * b.by) / (Math.PI / 2)) * x * NEAR * Math.exp(-x * x);
  }
  return by === 0 ? s : clamp(s + by * ease(Math.min(s, w.len - s) / 0.6), 0, w.len);
}

/** Where somebody is on their way. They do not turn as sharply as it does. */
export function walkedTo(step: Extract<PersonStep, { kind: 'drive' }>, t: number, out: Spot): number {
  const w = wayOf(step.path);
  const last = step.knots.at(-1)![1];
  const s = slowed(w, t >= step.t1 ? last : smoothDistance(step.knots, t, PERSON_BODY.ramp));
  onPath(step.path, s, PERSON_BODY.axle + 0.2 * ease(Math.min(s, w.len - s) / 0.7), out);
  return s;
}

const took: Step = { from: 0, to: 0, u: 0 };
const put = { x: 0, y: 0, z: 0, yaw: 0 };
const put2 = { x: 0, y: 0, z: 0, yaw: 0 };
/** Where a foot stands that is put down after `d` metres, in the space of the figure. On a ramp it is higher or lower. */
function placed(w: Way, d: number, side: number, root: Spot, c: number, sn: number, out: typeof put): void {
  onPath(w.path, d, PERSON_BODY.axle, at);
  const x = at.x - Math.sin(at.heading) * side * LATERAL - root.x;
  const z = at.z + Math.cos(at.heading) * side * LATERAL - root.z;
  out.x = x * c + z * sn;
  out.z = -x * sn + z * c;
  out.y = at.y - root.y;
  out.yaw = wrapAngle(at.heading - root.heading);
}

/** `then` is how they turn when they have arrived, if they do. */
export function walking(
  st: Stance,
  step: Extract<PersonStep, { kind: 'drive' }>,
  t: number,
  seed: number,
  root: Spot,
  s: number,
  then: Extract<PersonStep, { kind: 'turn' }> | null,
): void {
  const { ramp } = PERSON_BODY;
  const w = wayOf(step.path);
  const r = 1.5 * ramp;
  const before = distanceAt(step.knots, t - r);
  const now = distanceAt(step.knots, t);
  const after = distanceAt(step.knots, t + r);
  const pace = clamp((after - before) / (2 * r * WALK_SPEED));
  const c = Math.cos(root.heading);
  const sn = Math.sin(root.heading);
  // Somebody who has to wait on the way puts their feet side by side.
  const waits = ease(Math.min(s, w.len - s) / 0.5);
  for (let f = 0; f < 2; f++) {
    const side = f === 0 ? -1 : 1;
    const { from, to, u } = footAt(w, f as 0 | 1, s, took);
    const foot = st.feet[f]!;
    placed(w, from, side, root, c, sn, put);
    if (u > 0) placed(w, to, side, root, c, sn, put2);
    const b = u > 0 ? put2 : put;
    const k = mix(u, ease(u), 0.75);
    const far = Math.min(1, (to - from) / 0.6);
    // It comes down with the heel first, is flat while the body passes over it, and leaves with the toes last.
    const q = (s - from) / w.stride;
    const heel = PUSH * ease((q - 0.05) / (STANCE - 0.05)) * far;
    const strike = from > 0.01 ? -STRIKE * (1 - ease((q + STANCE) / 0.1)) : 0;
    foot.down = u <= 0 || u >= 1;
    foot.x = mix(put.x, b.x, k);
    foot.z = mix(put.z, b.z, k);
    foot.yaw = mix(put.yaw, b.yaw, k) + side * TOES_OUT;
    foot.y = mix(put.y, b.y, k);
    if (foot.down) {
      foot.roll = u >= 1 ? -STRIKE * far : heel + strike;
      foot.toes = Math.min(0, foot.roll);
    } else {
      foot.y += Math.sin(Math.PI * u) * 0.05 * far;
      foot.roll =
        mix(heel, -STRIKE * far, ease(u * 1.08 - 0.06)) + 0.24 * far * Math.sin(Math.PI * clamp(u / 0.5));
      foot.toes = mix(0, foot.roll, ease(u * 3));
    }
    // The last steps are put down flat, for whoever stands there afterwards.
    if (to >= w.len && foot.roll < 0) {
      const last = ease((w.len - s) / 0.2);
      foot.roll *= last;
      foot.toes *= last;
    }
    // One foot after the other.
    const going = ease(f === 0 ? pace * 2 : pace * 2 - 0.6);
    const still = (1 - going) * waits;
    if (still > 0) {
      const d = Math.hypot(foot.x, foot.z - side * LATERAL);
      foot.x *= 1 - still;
      foot.z = mix(foot.z, side * LATERAL, still);
      foot.yaw = mix(foot.yaw, side * TOES_OUT, still);
      foot.roll *= 1 - still;
      foot.toes *= 1 - still;
      foot.y = foot.y * (1 - still) + 4 * still * (1 - still) * 0.03 * Math.min(1, d / 0.3);
      // Put beside the other one, it is moved, unless it is there already.
      foot.down &&= still > 0.999 || d < 0.004;
    }
  }

  const seconds = t * SECONDS;
  const phase = (2 * Math.PI * s) / w.stride;
  const k = ease(pace * 1.1);
  // The left leg ahead is 1; the arms follow the legs a moment later.
  const left = -Math.sin(phase);
  const arms = -Math.sin(phase - 0.3) * (0.9 + 0.05 * (seed % 5));
  st.hip.y = (-0.034 + 0.02 * Math.cos(2 * phase)) * k;
  st.hip.z = -0.022 * Math.cos(phase) * k;
  st.hip.yaw = -0.1 * left * k;
  st.hip.roll = 0.04 * Math.cos(phase - 0.2) * k;
  // Into it when setting off, and back when stopping.
  const push = clamp((after - 2 * now + before) / (r * WALK_SPEED), -1, 1);
  st.lean = 0.05 * k + 0.06 * push;
  st.twist = 0.13 * arms * k;
  for (let f = 0; f < 2; f++) {
    const a = st.arms[f]!;
    const ahead = f === 0 ? -arms : arms;
    a.swing = mix(a.swing, -0.03 + 0.36 * ahead, k);
    a.bend = mix(a.bend, 0.34 + 0.17 * ahead, k);
    a.out = mix(a.out, 0.075, k);
  }

  // The head goes first into a corner, then the shoulders, then the rest.
  onPath(w.path, Math.min(w.len, s + 0.95), PERSON_BODY.axle, at);
  let into = wrapAngle(at.heading - root.heading);
  if (then) {
    // The way round that they are going to take, also when it is right behind them.
    const turns = wrapAngle(then.heading - root.heading) + wrapAngle(then.to - then.heading);
    into = mix(into * k, turns, ease(1 - (step.t1 - t) / LOOKS_AHEAD_MIN));
  } else into *= k;
  into = clamp(into, -1.2, 1.2);
  st.headYaw = 0.6 * into + 0.16 * glance(seconds, seed, 3.1) * k;
  st.headPitch = 0.03;
  st.twist -= 0.26 * into;
  st.hip.roll -= 0.03 * into * k;

  // At the kerb they stand at ease, and look left and right for what is coming.
  const standing = (1 - ease(pace * 3)) * waits;
  if (standing > 0) {
    st.headYaw += 0.75 * glance(seconds, seed + 5, 1.5, true) * standing;
    atEase(st, seconds, seed, standing);
  }
}
/** Minutes before they arrive at which people look where they are going to turn. */
export const LOOKS_AHEAD_MIN = 0.035;

/** Weight on one leg, then on the other, the way people stand who have nothing to do for a moment. */
export function atEase(st: Stance, seconds: number, seed: number, k: number): void {
  const side = glance(seconds, seed + 11, 5.5, true);
  st.hip.z += 0.036 * side * k;
  st.hip.roll -= 0.055 * side * k;
  st.hip.y -= 0.01 * k;
  st.twist += 0.05 * side * k;
}

// ------------------------------------------------------------------ turning on the spot

export function turning(
  st: Stance,
  step: Extract<PersonStep, { kind: 'turn' }>,
  t: number,
  heading: number,
): void {
  const all = wrapAngle(step.to - step.heading);
  const u = clamp((t - step.t0) / Math.max(1e-6, step.t1 - step.t0));
  const n = Math.max(1, Math.ceil(Math.abs(all) / 0.9));
  const size = Math.min(1, 0.3 + Math.abs(all));
  // The foot on the side it turns to goes first.
  const first = all > 0 ? 1 : 0;
  for (let f = 0; f < 2; f++) {
    const foot = st.feet[f]!;
    const k = u * 2 * n - (f === first ? 0 : 1);
    const j = Math.floor(k / 2);
    const go = clamp(k - 2 * j);
    const done = clamp((j + ease(go)) / n);
    const yaw = wrapAngle(step.heading + all * done - heading);
    const side = f === 0 ? -1 : 1;
    foot.x = -Math.sin(yaw) * side * LATERAL;
    foot.z = Math.cos(yaw) * side * LATERAL;
    foot.yaw += yaw;
    const up = j >= 0 && j < n && go > 0 && go < 1;
    const lift = up ? Math.sin(Math.PI * go) : 0;
    foot.y = lift * 0.035 * size;
    foot.roll = lift * 0.3 * size;
    foot.down = !up;
    // The weight is on the other one meanwhile.
    st.hip.z -= side * 0.026 * lift * size;
    st.hip.roll += side * 0.03 * lift * size;
  }
  // The head is there first, then the shoulders.
  const left = all * (1 - smoothStep(u));
  const k = ease((1 - u) * 5);
  st.headYaw = clamp(left * 0.6, -0.72, 0.72) * k;
  st.twist = -clamp(left * 0.26, -0.31, 0.31) * k;
  st.hip.y = -0.012 * ease(u * 5) * k;
  for (const a of st.arms) a.out += 0.05 * Math.sin(Math.PI * u) * size;
}
