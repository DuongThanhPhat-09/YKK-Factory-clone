import {
  distanceAt,
  lengthOf,
  newSpot,
  PERSON_BODY,
  type PersonStep,
  pose as onPath,
  smoothDistance,
  stepPose,
  TABLE,
  WALK_SPEED,
  wrapAngle,
} from '@twin/shared';
import * as THREE from 'three';

/*
 * How somebody holds themselves at a moment, worked out from what they are doing and since when, and from how far they
 * have walked. Nothing is kept from frame to frame: the same moment always looks the same, it stands still when the
 * simulation is paused, and at a higher speed it simply goes faster. Feet are put down at places on the way and stay
 * there until they are lifted, so they never slide.
 *
 * In the space of the figure +x is ahead, +y up and +z to the right. Lengths are metres.
 */

export const BONES = [
  'pelvis',
  'chest',
  'head',
  'upperArmL',
  'upperArmR',
  'foreArmL',
  'foreArmR',
  'handL',
  'handR',
  'thighL',
  'thighR',
  'shinL',
  'shinR',
  'footL',
  'footR',
] as const;
export type BoneName = (typeof BONES)[number];
const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;

/** Where the joints are when standing upright with the arms down. */
export const BODY = {
  pelvis: 0.925,
  waist: 1.07,
  neck: 1.5,
  shoulder: 1.415,
  shoulderZ: 0.185,
  upperArm: 0.285,
  foreArm: 0.25,
  /** From the wrist to what a hand holds. */
  palm: 0.085,
  hipZ: 0.09,
  thigh: 0.415,
  shin: 0.42,
  ankle: 0.09,
  /** From the ankle to the ball of the foot, and to the heel. */
  ball: 0.13,
  heel: 0.06,
} as const;

/** Place of a bone's joint in that upright position. */
export function restOf(bone: BoneName): [number, number, number] {
  const z = bone.endsWith('L') ? -1 : 1;
  const b = BODY;
  switch (bone) {
    case 'pelvis':
      return [0, b.pelvis, 0];
    case 'chest':
      return [0, b.waist, 0];
    case 'head':
      return [0, b.neck, 0];
    case 'upperArmL':
    case 'upperArmR':
      return [0, b.shoulder, z * b.shoulderZ];
    case 'foreArmL':
    case 'foreArmR':
      return [0, b.shoulder - b.upperArm, z * b.shoulderZ];
    case 'handL':
    case 'handR':
      return [0, b.shoulder - b.upperArm - b.foreArm, z * b.shoulderZ];
    case 'thighL':
    case 'thighR':
      return [0, b.pelvis, z * b.hipZ];
    case 'shinL':
    case 'shinR':
      return [0, b.pelvis - b.thigh, z * b.hipZ];
    default:
      return [0, b.ankle, z * b.hipZ];
  }
}

/** What people carry about: along their shoulders, height, depth. */
export const BOX = { width: 0.36, height: 0.22, depth: 0.28 } as const;
/** Simulated minutes to seconds on the screen at normal speed. */
export const SECONDS = 16;
/** Length of two steps. */
const STRIDE = 1.24;
/** Share of a stride for which a foot stays on the floor, before and after the body is over it. */
const STANCE = 0.27;
const LATERAL = BODY.hipZ;

export interface Figure {
  /** Place in the scene, on the floor, and direction. */
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Place and rotation of each bone, in the space of the figure. */
  position: THREE.Vector3[];
  rotation: THREE.Quaternion[];
  /** The box this person carries about, if any: in the space of the figure while held, or else on a table. */
  held: boolean;
  box: THREE.Vector3;
  boxTilt: number;
  /** Where the feet touch the floor, scene coordinates, and whether they do. For checks. */
  feet: { x: number; y: number; z: number; down: boolean }[];
}
export const newFigure = (): Figure => ({
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  position: BONES.map(() => new THREE.Vector3()),
  rotation: BONES.map(() => new THREE.Quaternion()),
  held: false,
  box: new THREE.Vector3(),
  boxTilt: 0,
  feet: [
    { x: 0, y: 0, z: 0, down: true },
    { x: 0, y: 0, z: 0, down: true },
  ],
});

const clamp = (u: number, a = 0, b = 1) => Math.min(b, Math.max(a, u));
const ease = (u: number) => {
  const k = clamp(u);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

interface Foot {
  /** Ball of the foot on the floor, or above it, in the space of the figure. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Heel up, or toes up if negative. */
  roll: number;
  down: boolean;
}
interface Arm {
  /** Swing of the upper arm ahead, out to the side, and bend of the elbow. */
  swing: number;
  out: number;
  bend: number;
  /** Where the palm goes instead, and how far it has got there. */
  x: number;
  y: number;
  z: number;
  reach: number;
  /** 1: the palm faces in, as around a box. 0: it faces down. */
  grip: number;
}
interface Stance {
  hip: { x: number; y: number; z: number; yaw: number; roll: number };
  lean: number;
  twist: number;
  headYaw: number;
  headPitch: number;
  feet: [Foot, Foot];
  arms: [Arm, Arm];
}
const arm = (): Arm => ({ swing: 0.04, out: 0.1, bend: 0.2, x: 0, y: 0, z: 0, reach: 0, grip: 0 });
const foot = (side: number): Foot => ({
  x: 0,
  y: 0,
  z: side * LATERAL,
  yaw: side * -0.12,
  roll: 0,
  down: true,
});
const upright = (): Stance => ({
  hip: { x: 0, y: 0, z: 0, yaw: 0, roll: 0 },
  lean: 0,
  twist: 0,
  headYaw: 0,
  headPitch: 0,
  feet: [foot(-1), foot(1)],
  arms: [arm(), arm()],
});

const spot = newSpot();
const at = newSpot();

// ------------------------------------------------------------------ walking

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
/** Where foot `f` is after `s` metres: on the floor at `from`, or on its way to `to`, and how far (0..1). */
export function footAt(g: Gait, f: 0 | 1, s: number): { from: number; to: number; u: number } {
  const half = g.stride / 2;
  const at = (i: number) => clamp(i * half, 0, g.len);
  // The step this foot took last. The feet take turns; both begin side by side.
  let i = 2 * Math.floor((s / half + 2 * STANCE - f) / 2) + f;
  i = clamp(i, f === 0 ? 0 : -1, g.n % 2 === f ? g.n : g.n + 1);
  const next = i + 2;
  if (at(i) >= g.len) return { from: g.len, to: g.len, u: 0 };
  const lift = Math.max(0, i * half + STANCE * g.stride);
  const land = Math.min(g.len, next * half - STANCE * g.stride);
  return { from: at(i), to: at(next), u: land > lift ? clamp((s - lift) / (land - lift)) : 0 };
}

function walking(
  st: Stance,
  step: Extract<PersonStep, { kind: 'drive' }>,
  t: number,
  root: typeof spot,
): void {
  const { ramp, axle } = PERSON_BODY;
  const s = smoothDistance(step.knots, t, ramp);
  const g = gaitOf(lengthOf(step.path));
  const pace = clamp(
    (distanceAt(step.knots, t + 1.5 * ramp) - distanceAt(step.knots, t - 1.5 * ramp)) /
      (3 * ramp * WALK_SPEED),
  );
  const [c, sn] = [Math.cos(root.heading), Math.sin(root.heading)];
  // Somebody who has to wait on the way puts their feet side by side.
  const waits = ease(Math.min(s, g.len - s) / 0.5);
  const place = (d: number, side: number) => {
    onPath(step.path, d, axle, at);
    const x = at.x - Math.sin(at.heading) * side * LATERAL - root.x;
    const z = at.z + Math.cos(at.heading) * side * LATERAL - root.z;
    return { x: x * c + z * sn, z: -x * sn + z * c, yaw: wrapAngle(at.heading - root.heading) };
  };
  ([0, 1] as const).forEach((f) => {
    const side = f === 0 ? -1 : 1;
    const { from, to, u } = footAt(g, f, s);
    const foot = st.feet[f];
    const a = place(from, side);
    const b = u > 0 ? place(to, side) : a;
    const k = ease(u);
    const far = Math.min(1, (to - from) / 0.6);
    // Behind the body the heel comes up; ahead of it the toes do.
    const past = (s - from) / g.stride;
    const standing = u <= 0 || u >= 1;
    const heel = 0.85 * ease((past - 0.08) / (STANCE - 0.08)) * far;
    const touch = from > 0.01 ? -0.22 * ease((-past - STANCE + 0.1) / 0.1) : 0;
    foot.x = mix(a.x, b.x, k);
    foot.z = mix(a.z, b.z, k);
    foot.yaw = mix(a.yaw, b.yaw, k) + side * -0.1;
    foot.roll = standing ? (u >= 1 ? -0.22 * far : heel + touch) : mix(heel, -0.22 * far, ease(u * 1.15));
    foot.y = standing ? 0 : Math.sin(Math.PI * u) * 0.075 * far;
    foot.down = standing;
    // One foot after the other.
    const going = ease(f === 0 ? pace * 2 : pace * 2 - 0.6);
    const w = (1 - going) * waits;
    if (w > 0) {
      const d = Math.hypot(foot.x, foot.z - side * LATERAL);
      foot.x *= 1 - w;
      foot.z = mix(foot.z, side * LATERAL, w);
      foot.yaw *= 1 - w;
      foot.roll *= 1 - w;
      foot.y = foot.y * (1 - w) + 4 * w * (1 - w) * 0.03 * Math.min(1, d / 0.3);
      // Put beside the other one, it is moved, unless it is there already.
      foot.down &&= w > 0.999 || d < 0.004;
    }
  });
  const phase = (2 * Math.PI * s) / g.stride;
  const left = -Math.sin(phase);
  const k = ease(pace * 1.1);
  st.hip.y = 0.012 * Math.cos(2 * phase) * k;
  st.hip.z = -0.02 * Math.cos(phase) * k;
  st.hip.yaw = -0.09 * left * k;
  st.hip.roll = 0.035 * Math.cos(phase) * k;
  st.lean = 0.045 * k;
  st.twist = 0.12 * left * k;
  st.arms[0].swing = 0.04 - 0.44 * left * k;
  st.arms[1].swing = 0.04 + 0.44 * left * k;
  for (const a of st.arms) a.bend = 0.2 + (0.22 + Math.max(0, a.swing) * 0.6) * k;
  // Looks left and right before crossing.
  if (pace < 0.05 && waits > 0.9) st.headYaw = 0.7 * Math.sin(t * SECONDS * 1.3);
}

// ------------------------------------------------------------------ turning on the spot

function turning(st: Stance, step: Extract<PersonStep, { kind: 'turn' }>, t: number, heading: number): void {
  const all = wrapAngle(step.to - step.heading);
  const u = clamp((t - step.t0) / Math.max(1e-6, step.t1 - step.t0));
  const n = Math.max(1, Math.ceil(Math.abs(all) / 0.9));
  // The foot on the side it turns to goes first.
  const first = all > 0 ? 1 : 0;
  st.feet.forEach((foot, f) => {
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
    foot.y = up ? Math.sin(Math.PI * go) * 0.045 * Math.min(1, 0.3 + Math.abs(all)) : 0;
    foot.down = !up;
  });
  const left = wrapAngle(step.to - heading);
  st.headYaw = clamp(left * 0.5, -0.6, 0.6) * ease((1 - u) * 4) * ease(u * 4);
}

// ------------------------------------------------------------------ doing something

/** Ahead of the body, where a box is held. */
const HOLD = { x: 0.33, y: 1.06 } as const;
const ON_TABLE = { x: 0.62, y: TABLE.height + BOX.height / 2 } as const;

function reachFor(a: Arm, x: number, y: number, z: number, reach: number, grip = 0): void {
  Object.assign(a, { x, y, z, reach, grip });
}
function hold(st: Stance, box: THREE.Vector3, reach: number): void {
  reachFor(st.arms[0], box.x, box.y, box.z - BOX.width / 2 - 0.02, reach, 1);
  reachFor(st.arms[1], box.x, box.y, box.z + BOX.width / 2 + 0.02, reach, 1);
}

/** Takes the box from the table, or puts it there if `back`. */
function handling(st: Stance, fig: Figure, u: number, back: boolean): void {
  const k = back ? 1 - u : u;
  const reach = ease(k / 0.38);
  const lift = ease((k - 0.44) / 0.46);
  fig.box.set(
    mix(ON_TABLE.x, HOLD.x, lift),
    mix(ON_TABLE.y, HOLD.y, lift) + Math.sin(Math.PI * lift) * 0.07,
    0,
  );
  fig.held = k > 0.42;
  hold(st, fig.box, reach);
  // Leans over, with the knees a little bent.
  const over = ease(k / 0.4) * (1 - ease((k - 0.5) / 0.42));
  st.lean = 0.32 * over;
  st.hip.x = -0.06 * over;
  st.hip.y = -0.035 * over;
  st.headPitch = 0.28 * over + 0.06;
}

/** 0 at both ends of something that takes `all` seconds, 1 in between. */
const during = (x: number, all: number, edge = 0.7) =>
  ease(x / Math.min(edge, all / 2)) * ease((all - x) / Math.min(edge, all / 2));

const GESTURE_S = 4.4;
function inspecting(st: Stance, x: number, all: number, seed: number): void {
  const n = Math.max(1, Math.round(all / GESTURE_S));
  const each = all / n;
  const i = Math.min(n - 1, Math.floor(x / each));
  const c = x - i * each;
  const k = during(c, each, 0.9);
  const hand = st.arms[(seed + i) % 2 === 0 ? 1 : 0]!;
  const side = hand === st.arms[1] ? 1 : -1;
  switch ((seed + i) % 3) {
    case 0: // looks it over
      st.headYaw = 0.55 * Math.sin((c / each) * 2 * Math.PI) * k;
      st.headPitch = 0.12 * k;
      st.twist = 0.12 * Math.sin((c / each) * 2 * Math.PI) * k;
      reachFor(hand, 0.2, 1.17, side * 0.06, k * 0.9, 0.4);
      break;
    case 1: {
      // works at a panel
      const tap = Math.sin(c * 5.2);
      reachFor(
        hand,
        0.47 + 0.025 * tap,
        1.26 + 0.05 * Math.sin(c * 1.7),
        side * (0.1 + 0.06 * Math.sin(c * 2.1)),
        k,
      );
      st.lean = 0.1 * k;
      st.headPitch = 0.2 * k;
      st.headYaw = side * -0.12 * k;
      st.twist = side * 0.12 * k;
      break;
    }
    default: // bends down to look closer
      st.lean = 0.5 * k;
      st.hip.x = -0.1 * k;
      st.hip.y = -0.07 * k;
      st.headPitch = -0.12 * k;
      st.headYaw = 0.25 * Math.sin(c * 1.4) * k;
      reachFor(hand, 0.5, 0.94 + 0.02 * Math.sin(c * 2), side * 0.16, k);
  }
}

/** Places of both hands over a carton on the packing table: seconds, left x y z, right x y z. */
const PACKING: readonly (readonly number[])[] = [
  [0, 0.6, 1.2, -0.3, 0.6, 1.2, 0.3],
  [0.9, 0.62, 1.19, -0.05, 0.62, 1.19, 0.05],
  [1.5, 0.62, 1.17, -0.05, 0.62, 1.17, 0.05],
  [2.2, 0.58, 1.06, -0.25, 0.78, 1.2, 0.02],
  [3.6, 0.58, 1.06, -0.25, 0.46, 1.18, 0.02],
  [4.1, 0.58, 1.06, -0.25, 0.44, 1.1, 0.04],
  [4.8, 0.62, 1.03, -0.26, 0.62, 1.03, 0.26],
  [5.6, 0.66, 1.03, -0.25, 0.58, 1.03, 0.25],
  [6.4, 0.6, 1.2, -0.3, 0.6, 1.2, 0.3],
];
/** Height of the top of a carton on the packing table, and its size. */
export const CARTON = { width: 0.44, height: 0.27, depth: 0.32 } as const;
function packing(st: Stance, x: number, all: number): void {
  const end = PACKING.at(-1)![0]!;
  const c = x % end;
  const i = PACKING.findIndex((p) => p[0]! > c);
  const [a, b] = [PACKING[i - 1]!, PACKING[i]!];
  const u = ease((c - a[0]!) / (b[0]! - a[0]!));
  const k = during(x, all);
  const h = a.map((v, j) => mix(v, b[j]!, u));
  reachFor(st.arms[0], h[1]!, h[2]!, h[3]!, k, 0.35);
  reachFor(st.arms[1], h[4]!, h[5]!, h[6]!, k, 0.35);
  st.lean = 0.16 * k;
  st.headPitch = 0.34 * k;
  st.twist = (h[4]! - h[1]!) * -0.4 * k;
}

function idling(st: Stance, x: number, all: number, seed: number): void {
  const k = during(x, all, 1);
  const shift = Math.sin(x * 0.55);
  st.hip.z = 0.03 * shift * k;
  st.hip.roll = -0.04 * shift * k;
  st.headYaw = (0.45 * Math.sin(x * 0.6 + seed) + 0.15 * Math.sin(x * 1.7)) * k;
  st.headPitch = 0.05 * Math.sin(x * 0.9) * k;
  if (seed % 2 === 0)
    // Hands on the hips.
    st.arms.forEach((a, f) => reachFor(a, 0.03, 1.0, (f === 0 ? -1 : 1) * 0.2, k, 1));
}

/** The seat is this far behind, and this high above the floor. */
const SEAT = { back: 0.36, height: 0.46 + 0.1 } as const;
function resting(st: Stance, x: number, all: number): void {
  const k = ease(x / 1.5) * ease((all - x) / 1.5);
  const moving = 4 * k * (1 - k);
  st.hip.x = -SEAT.back * ease(k * 1.15);
  st.hip.y = (SEAT.height - BODY.pelvis) * k;
  st.lean = 0.45 * moving + 0.1 * k;
  st.headYaw = 0.4 * Math.sin(x * 0.45) * k;
  st.headPitch = 0.12 * k;
  st.arms.forEach((a, f) => reachFor(a, 0.0, 0.64, (f === 0 ? -1 : 1) * 0.13, k));
  for (const foot of st.feet) foot.yaw *= 1 + k;
}

// ------------------------------------------------------------------ bones

const v = () => new THREE.Vector3();
const [hip, knee, end, dir, pole, side, down, tmp, ax, ay, az] = Array.from({ length: 11 }, v) as [
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
];
const basis = new THREE.Matrix4();
const [qa, qb] = [new THREE.Quaternion(), new THREE.Quaternion()];
const euler = new THREE.Euler();

/** Turns what hangs down so that it points along `along`, with its front towards `front`. */
function pointing(along: THREE.Vector3, front: THREE.Vector3, out: THREE.Quaternion): void {
  ay.copy(along).normalize().negate();
  ax.copy(front).addScaledVector(ay, -front.dot(ay));
  if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0).addScaledVector(ay, -ay.x);
  ax.normalize();
  az.crossVectors(ax, ay);
  out.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
}
const [du, dv, fu, fv] = [v(), v(), v(), v()];
/**
 * Turns the two bones of a limb along it. Their fronts stay on the same side of it while it bends, however far: `way` is
 * 1 for an elbow, which bends to the front, and -1 for a knee. `front` is for a limb that is straight.
 */
function limb(
  from: THREE.Vector3,
  mid: THREE.Vector3,
  to: THREE.Vector3,
  way: 1 | -1,
  front: THREE.Vector3,
  upper: THREE.Quaternion,
  lower: THREE.Quaternion,
): void {
  du.subVectors(mid, from).normalize();
  dv.subVectors(to, mid).normalize();
  const c = du.dot(dv);
  fu.copy(dv).addScaledVector(du, -c).multiplyScalar(way);
  fv.copy(du).addScaledVector(dv, -c).multiplyScalar(-way);
  // How much the bend says about it: next to nothing for a limb that is almost straight.
  const bent = ease((fu.length() - 0.03) / 0.2);
  fu.normalize()
    .multiplyScalar(bent)
    .addScaledVector(front, 1 - bent);
  fv.normalize()
    .multiplyScalar(bent)
    .addScaledVector(front, 1 - bent);
  pointing(du, fu, upper);
  pointing(dv, fv, lower);
}
/** The joint between two bones that go from `from` towards `to`, bent towards `pole`. Moves `to` into reach. */
function bend(
  from: THREE.Vector3,
  to: THREE.Vector3,
  l1: number,
  l2: number,
  pole: THREE.Vector3,
  out: THREE.Vector3,
) {
  dir.subVectors(to, from);
  const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 1e-4);
  dir.normalize();
  to.copy(from).addScaledVector(dir, d);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  out.copy(from).addScaledVector(dir, a).addScaledVector(side, h);
}
/** Ankle above a foot whose ball, or heel, stays on the floor. */
function ankleOf(f: Foot, out: THREE.Vector3): void {
  const r = f.roll;
  const { ball, heel, ankle } = BODY;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  // x is measured from where the ankle is when the foot is flat.
  const x = r >= 0 ? ball - ball * c + ankle * s : -heel + heel * c + ankle * s;
  const y = r >= 0 ? ball * s + ankle * c : ankle * c - heel * s;
  out.set(f.x + x * Math.cos(f.yaw), f.y + y, f.z + x * Math.sin(f.yaw));
}

function solve(st: Stance, fig: Figure): void {
  const { position: p, rotation: q } = fig;
  // Feet first: the hips come down as far as the legs need.
  const L = BODY.thigh + BODY.shin - 0.004;
  let top = BODY.pelvis + st.hip.y;
  st.feet.forEach((f, i) => {
    ankleOf(f, end);
    p[B.footL + i]!.copy(end);
    const z = st.hip.z + (i === 0 ? -1 : 1) * BODY.hipZ;
    const flat = Math.hypot(end.x - st.hip.x, end.z - z);
    top = Math.min(top, end.y + Math.sqrt(Math.max(0.05, L * L - flat * flat)));
  });
  p[B.pelvis]!.set(st.hip.x, top, st.hip.z);
  q[B.pelvis]!.setFromEuler(euler.set(st.hip.roll, st.hip.yaw, -st.lean * 0.35, 'YXZ'));
  st.feet.forEach((f, i) => {
    const s = i === 0 ? -1 : 1;
    hip
      .set(0, 0, s * BODY.hipZ)
      .applyQuaternion(q[B.pelvis]!)
      .add(p[B.pelvis]!);
    end.copy(p[B.footL + i]!);
    pole.set(Math.cos(f.yaw), 0, Math.sin(f.yaw));
    pole.z += s * 0.12;
    bend(hip, end, BODY.thigh, BODY.shin, pole, knee);
    p[B.thighL + i]!.copy(hip);
    p[B.shinL + i]!.copy(knee);
    p[B.footL + i]!.copy(end);
    limb(hip, knee, end, -1, pole, q[B.thighL + i]!, q[B.shinL + i]!);
    q[B.footL + i]!.setFromEuler(euler.set(0, -f.yaw, -f.roll, 'YXZ'));
  });

  // The back: leans and twists from the waist.
  tmp.set(0, BODY.waist - BODY.pelvis, 0).applyQuaternion(q[B.pelvis]!);
  p[B.chest]!.copy(p[B.pelvis]!).add(tmp);
  q[B.chest]!.setFromEuler(euler.set(-st.hip.roll * 0.5, st.twist, -st.lean, 'YXZ'));
  tmp.set(0, BODY.neck - BODY.waist, 0).applyQuaternion(q[B.chest]!);
  p[B.head]!.copy(p[B.chest]!).add(tmp);
  // The head stays level, but for where it looks.
  q[B.head]!.setFromEuler(euler.set(0, -st.headYaw, -(st.headPitch + st.lean * 0.45), 'YXZ'));

  st.arms.forEach((a, i) => {
    const s = i === 0 ? -1 : 1;
    const chest = q[B.chest]!;
    const shoulder = p[B.upperArmL + i]!;
    shoulder
      .set(0, BODY.shoulder - BODY.waist, s * BODY.shoulderZ)
      .applyQuaternion(chest)
      .add(p[B.chest]!);
    // Hanging and swinging.
    qa.setFromEuler(euler.set(-s * a.out, 0, a.swing, 'ZXY')).premultiply(chest);
    knee.set(0, -BODY.upperArm, 0).applyQuaternion(qa).add(shoulder);
    qb.setFromEuler(euler.set(0, 0, a.bend)).premultiply(qa);
    end.set(0, -BODY.foreArm, 0).applyQuaternion(qb).add(knee);
    const hand = q[B.handL + i]!;
    hand.copy(qb);
    if (a.reach > 0) {
      // The palm is ahead of the wrist, and for something held from the side it is beside it.
      pole.set(a.x, a.y, a.z).sub(shoulder).normalize();
      tmp.set(a.x - pole.x * BODY.palm, a.y - pole.y * BODY.palm * 0.5, a.z - pole.z * BODY.palm);
      end.lerp(tmp, a.reach);
      // Elbows point down and out.
      pole.set(-0.45, -0.8, s * 0.45);
      bend(shoulder, end, BODY.upperArm, BODY.foreArm, pole, knee);
      down.subVectors(end, knee);
      side.set(a.x, a.y, a.z).sub(end).normalize();
      dir.copy(down).normalize().lerp(side, 0.75);
      // Around a box the thumbs are up; on top of something the backs of the hands are.
      tmp.set(0.2, 1, 0).lerp(pole.set(-0.1, 0.25, s), 1 - a.grip);
      pointing(dir, tmp, qa);
      hand.slerp(qa, a.reach);
    }
    p[B.foreArmL + i]!.copy(knee);
    p[B.handL + i]!.copy(end);
    tmp.set(1, 0, s * 0.3).applyQuaternion(chest);
    limb(shoulder, knee, end, 1, tmp, q[B.upperArmL + i]!, q[B.foreArmL + i]!);
  });
}

/** How somebody holds themselves at a time, while they do `step`. `seed` makes people differ a little. */
export function figureAt(step: PersonStep, t: number, seed: number, out: Figure): Figure {
  const root = stepPose(step, t, PERSON_BODY, spot);
  out.x = root.x;
  out.y = root.y;
  out.z = root.z;
  out.heading = root.heading;
  const st = upright();
  const seconds = t * SECONDS;
  const carries = step.box === null;
  out.held = carries;
  out.box.set(HOLD.x, HOLD.y, 0);
  out.boxTilt = 0;
  if (step.kind === 'drive') walking(st, step, t, root);
  else if (step.kind === 'turn') turning(st, step, t, root.heading);
  else {
    const x = Math.max(0, (t - step.t0) * SECONDS);
    const all = (step.t1 - step.t0) * SECONDS;
    const u = clamp(x / all);
    if (step.do === 'PICK') handling(st, out, u, false);
    else if (step.do === 'PLACE') handling(st, out, u, true);
    else if (x < all) {
      if (step.do === 'INSPECT') inspecting(st, x, all, seed);
      else if (step.do === 'PACK') packing(st, x, all);
      else if (step.do === 'REST') resting(st, x, all);
      else if (!carries) idling(st, x, all, seed);
    }
  }
  if (carries && !(step.kind === 'rest' && step.do === 'PLACE')) {
    // Both hands are taken: it is held close, and moves with the steps.
    out.box.y += step.kind === 'drive' ? st.hip.y * 1.5 : 0;
    out.box.z += st.hip.z;
    st.twist *= 0.3;
    st.lean -= 0.05;
    hold(st, out.box, 1);
  }
  // Breathing.
  st.lean += 0.008 * Math.sin(seconds * 1.6 + seed);
  st.arms.forEach((a) => (a.out += 0.012 * Math.sin(seconds * 1.6 + seed)));
  solve(st, out);
  const [c, s] = [Math.cos(root.heading), Math.sin(root.heading)];
  st.feet.forEach((f, i) => {
    const o = out.feet[i]!;
    o.x = root.x + f.x * c - f.z * s;
    o.z = root.z + f.x * s + f.z * c;
    o.y = f.y;
    o.down = f.down;
  });
  return out;
}
