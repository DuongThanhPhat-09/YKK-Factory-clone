import * as THREE from 'three';

/*
 * The body of a figure: its bones, what somebody holds themselves by (a stance), and how the one follows from the other.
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
  'toesL',
  'toesR',
] as const;
export type BoneName = (typeof BONES)[number];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;

/** Where the joints are when standing upright with the arms down. */
export const BODY = {
  pelvis: 0.925,
  waist: 1.07,
  neck: 1.5,
  shoulder: 1.415,
  shoulderZ: 0.178,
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
    case 'toesL':
    case 'toesR':
      return [b.ball, 0, z * b.hipZ];
    default:
      return [0, b.ankle, z * b.hipZ];
  }
}

/** What people carry about: along their shoulders, height, depth. */
export const BOX = { width: 0.36, height: 0.22, depth: 0.28 } as const;
/** The product somebody packs: along their shoulders, height, depth. */
export const BAG = { width: 0.2, height: 0.05, depth: 0.15 } as const;
/** Ahead of the body, where a box is held. */
export const HOLD = { x: 0.33, y: 1.06 } as const;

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
  /** What somebody who packs has before them: the carton on the table, and a product, wherever it is at the moment. */
  carton: THREE.Vector3;
  bag: THREE.Vector3;
  bagTilt: number;
  /** Whether there is a product: only one that the machine has made, and until it is packed away. */
  bagShown: boolean;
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
  carton: new THREE.Vector3(),
  bag: new THREE.Vector3(),
  bagTilt: 0,
  bagShown: false,
  feet: [
    { x: 0, y: 0, z: 0, down: true },
    { x: 0, y: 0, z: 0, down: true },
  ],
});

export const clamp = (u: number, a = 0, b = 1) => Math.min(b, Math.max(a, u));
export const ease = (u: number) => {
  const k = clamp(u);
  return k * k * (3 - 2 * k);
};
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Foot {
  /** Ball of the foot on the floor, or above it, in the space of the figure. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Heel up, or toes up if negative. */
  roll: number;
  /** The same for the toes: they stay flat on the floor while the heel comes up. */
  toes: number;
  down: boolean;
}
export interface Arm {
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
export interface Stance {
  hip: { x: number; y: number; z: number; yaw: number; roll: number };
  lean: number;
  /** To the left, if positive. */
  twist: number;
  /** To the right, and down, if positive. */
  headYaw: number;
  headPitch: number;
  feet: [Foot, Foot];
  arms: [Arm, Arm];
}
const arm = (): Arm => ({ swing: 0, out: 0, bend: 0, x: 0, y: 0, z: 0, reach: 0, grip: 0 });
const foot = (): Foot => ({ x: 0, y: 0, z: 0, yaw: 0, roll: 0, toes: 0, down: true });
export const newStance = (): Stance => ({
  hip: { x: 0, y: 0, z: 0, yaw: 0, roll: 0 },
  lean: 0,
  twist: 0,
  headYaw: 0,
  headPitch: 0,
  feet: [foot(), foot()],
  arms: [arm(), arm()],
});
/** How far the feet point outwards. */
export const TOES_OUT = 0.12;
/** Standing upright, with the arms down. */
export function upright(st: Stance): Stance {
  const { hip } = st;
  hip.x = hip.y = hip.z = hip.yaw = hip.roll = 0;
  st.lean = st.twist = st.headYaw = st.headPitch = 0;
  for (let f = 0; f < 2; f++) {
    const side = f === 0 ? -1 : 1;
    const foot = st.feet[f]!;
    foot.x = foot.y = foot.roll = foot.toes = 0;
    foot.z = side * BODY.hipZ;
    foot.yaw = side * TOES_OUT;
    foot.down = true;
    const a = st.arms[f]!;
    a.swing = 0.03;
    a.out = 0.09;
    a.bend = 0.24;
    a.x = a.y = a.z = a.reach = a.grip = 0;
  }
  return st;
}

/** Brings a stance to what it was before: wholly, if `k` is 0. The feet are left where they are put. */
export function changeOver(was: Stance, st: Stance, k: number): void {
  for (const key of ['x', 'y', 'z', 'yaw', 'roll'] as const) st.hip[key] = mix(was.hip[key], st.hip[key], k);
  for (const key of ['lean', 'twist', 'headYaw', 'headPitch'] as const) st[key] = mix(was[key], st[key], k);
  for (let f = 0; f < 2; f++) {
    const [a, b] = [was.arms[f]!, st.arms[f]!];
    for (const key of ['swing', 'out', 'bend', 'grip'] as const) b[key] = mix(a[key], b[key], k);
    // An arm that reaches for nothing has no place to come from.
    for (const key of ['x', 'y', 'z'] as const)
      if (b.reach <= 0) b[key] = a[key];
      else if (a.reach > 0) b[key] = mix(a[key], b[key], k);
    b.reach = mix(a.reach, b.reach, k);
  }
}

export function reachFor(a: Arm, x: number, y: number, z: number, reach: number, grip = 0): void {
  a.x = x;
  a.y = y;
  a.z = z;
  a.reach = reach;
  a.grip = grip;
}
/** Both hands at the sides of something that is `width` wide. */
export function hold(st: Stance, at: THREE.Vector3, width: number, reach: number): void {
  reachFor(st.arms[0], at.x, at.y, at.z - width / 2 - 0.02, reach, 1);
  reachFor(st.arms[1], at.x, at.y, at.z + width / 2 + 0.02, reach, 1);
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
const [du, dv, fu, fv, elbow, aim] = [v(), v(), v(), v(), v(), v()];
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

/** Places the bones for a stance. */
export function solve(st: Stance, fig: Figure): void {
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
    const turned = q[B.footL + i]!.setFromEuler(euler.set(0, -f.yaw, -f.roll, 'YXZ'));
    // The toes hang on the ball of the foot.
    p[B.toesL + i]!.set(BODY.ball, -BODY.ankle, 0).applyQuaternion(turned).add(end);
    q[B.toesL + i]!.setFromEuler(euler.set(0, -f.yaw, -f.toes, 'YXZ'));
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
    // A shoulder goes along with an arm that is stretched out.
    const out = a.reach * clamp((Math.hypot(a.x, a.y - BODY.shoulder) - 0.35) / 0.2);
    shoulder
      .set(0.035 * out, BODY.shoulder - BODY.waist + 0.008 * out, s * (BODY.shoulderZ - 0.012 * out))
      .applyQuaternion(chest)
      .add(p[B.chest]!);
    // Hanging and swinging.
    qa.setFromEuler(euler.set(-s * a.out, 0, a.swing, 'ZXY')).premultiply(chest);
    knee.set(0, -BODY.upperArm, 0).applyQuaternion(qa).add(shoulder);
    qb.setFromEuler(euler.set(0, 0, a.bend)).premultiply(qa);
    end.set(0, -BODY.foreArm, 0).applyQuaternion(qb).add(knee);
    const hand = q[B.handL + i]!;
    hand.copy(qb);
    // Where the elbow is: behind, while the arm hangs.
    elbow.set(-1, 0, 0).applyQuaternion(qa);
    if (a.reach > 0) {
      // The palm is ahead of the wrist, and for something held from the side it is beside it.
      pole.set(a.x, a.y, a.z).sub(shoulder).normalize();
      tmp.set(a.x - pole.x * BODY.palm, a.y - pole.y * BODY.palm * 0.5, a.z - pole.z * BODY.palm);
      end.lerp(tmp, a.reach);
      // The way the hand points in the end, wherever it is now.
      aim.set(pole.x, pole.y * 0.5, pole.z).normalize();
      // Elbows point down and out of what the hands are busy with.
      elbow.lerp(pole.set(-0.45, -0.8, s * 0.45), a.reach);
      bend(shoulder, end, BODY.upperArm, BODY.foreArm, elbow, knee);
      down.subVectors(end, knee);
      dir.copy(down).normalize().lerp(aim, 0.75);
      // Around a box the thumbs are up, or ahead if the hands hang; on top of something the backs of the hands are up.
      dir.normalize();
      tmp.set(0.1 - dir.y, 0.2 + Math.max(0, dir.x), 0).lerp(pole.set(-0.1, 0.25, -s), 1 - a.grip);
      // From how the hand hangs to that: by where it points and where the thumb is, and so never the long way round.
      dir.lerp(pole.set(0, -1, 0).applyQuaternion(qb), 1 - a.reach);
      tmp.lerp(pole.set(1, 0, 0).applyQuaternion(qb), 1 - a.reach);
      pointing(dir, tmp, hand);
    }
    p[B.foreArmL + i]!.copy(knee);
    p[B.handL + i]!.copy(end);
    limb(shoulder, knee, end, 1, elbow.negate(), q[B.upperArmL + i]!, q[B.foreArmL + i]!);
  });
}
