/**
 * Where a vehicle is at a time, given what it is doing. The server plans with these functions and the web app draws
 * with them, so that what is drawn is exactly where the vehicle is: on its way, never across a corner.
 */
import type { Point3 } from './nav';
import type { VehicleLive } from './flow';
import { LIFT_ACCEL_MIN, LIFT_DOOR_MIN, LIFT_TOTAL_MIN, LIFT_TRAVEL_MIN, LIFT_TURN_MIN } from './transport';
import { VEHICLES, type VehicleType } from './vehicles';

export type Knot = [t: number, s: number];

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Direction of the path here. */
  heading: number;
}
export const newSpot = (): Spot => ({ x: 0, y: 0, z: 0, heading: 0 });

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const smoothStep = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

/** Where the axles are, between the middle of a vehicle and its ends. */
export const AXLE = 0.4;
/** Half the time a vehicle takes to get up to speed, or to stop. Less for a fast one, so that it keeps to its timetable. */
export const rampOf = (speed: number) => Math.min(0.06, 1.8 / speed);

/** What the way a vehicle moves depends on of the vehicle itself. */
export interface MotionBody {
  axle: number;
  ramp: number;
}
export function motionBody(type: VehicleType): MotionBody {
  const { size, speed } = VEHICLES[type];
  return { axle: (size[0] / 2) * AXLE, ramp: rampOf(speed) };
}

// ------------------------------------------------------------------ geometry of a way

const lengths = new WeakMap<readonly Point3[], Float64Array>();
/** Distance of each point of a path from its start. */
function measure(path: readonly Point3[]): Float64Array {
  let cum = lengths.get(path);
  if (!cum) {
    cum = new Float64Array(path.length);
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      cum[i] = cum[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    lengths.set(path, cum);
  }
  return cum;
}
export const lengthOf = (path: readonly Point3[]): number => measure(path)[path.length - 1]!;

/** The point `s` metres along a path. */
export function along(path: readonly Point3[], s: number, out: Spot): Spot {
  const cum = measure(path);
  let lo = 1;
  let hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid]! < s) lo = mid + 1;
    else hi = mid;
  }
  const a = path[lo - 1]!;
  const b = path[lo]!;
  const len = cum[lo]! - cum[lo - 1]!;
  const t = len > 0 ? Math.min(1, Math.max(0, (s - cum[lo - 1]!) / len)) : 0;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
  out.z = a[2] + (b[2] - a[2]) * t;
  out.heading = Math.atan2(b[2] - a[2], b[0] - a[0]);
  return out;
}

/** A part of a path. */
export function stretch(path: readonly Point3[], s0: number, s1: number): Point3[] {
  const cum = measure(path);
  const end = (s: number): Point3 => {
    const p = along(path, s, newSpot());
    return [p.x, p.y, p.z];
  };
  return [end(s0), ...path.filter((_, i) => cum[i]! > s0 + 0.01 && cum[i]! < s1 - 0.01), end(s1)];
}

/** Like `along`, but mirrored at both ends, so that a vehicle that stands at an end stands right on it. */
function beyond(path: readonly Point3[], s: number, out: Spot): Spot {
  const len = lengthOf(path);
  if (s >= 0 && s <= len) return along(path, s, out);
  const end = s < 0 ? path[0]! : path[path.length - 1]!;
  along(path, Math.max(0, Math.min(len, s < 0 ? -s : 2 * len - s)), out);
  out.x = 2 * end[0] - out.x;
  out.z = 2 * end[2] - out.z;
  return out;
}

const front: Spot = newSpot();
/**
 * Where a vehicle is when it has driven `s` metres along a path: both its axles, `axle` metres from its middle, are on
 * the path. So it turns through corners without swinging out.
 */
export function pose(path: readonly Point3[], s: number, axle: number, out: Spot): Spot {
  const y = along(path, s, out).y;
  const heading = out.heading;
  beyond(path, s + axle, front);
  beyond(path, s - axle, out);
  const dx = front.x - out.x;
  const dz = front.z - out.z;
  out.heading = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dz, dx) : heading;
  out.x = (out.x + front.x) / 2;
  out.z = (out.z + front.z) / 2;
  out.y = y;
  return out;
}

// ------------------------------------------------------------------ time along a way

/** How far along it is at a time. */
export function distanceAt(knots: readonly Knot[], t: number): number {
  const n = knots.length;
  if (t <= knots[0]![0]) return knots[0]![1];
  if (t >= knots[n - 1]![0]) return knots[n - 1]![1];
  let lo = 1;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (knots[mid]![0] < t) lo = mid + 1;
    else hi = mid;
  }
  const a = knots[lo - 1]!;
  const b = knots[lo]!;
  return b[0] > a[0] ? a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]) : b[1];
}

/** The same, averaged over some time before and after: it gets up to speed and brakes, instead of jumping. */
export function smoothDistance(knots: readonly Knot[], t: number, w: number): number {
  const n = knots.length;
  if (t + w <= knots[0]![0]) return knots[0]![1];
  if (t - w >= knots[n - 1]![0]) return knots[n - 1]![1];
  let sum = 0;
  for (let k = 0; k < 6; k++) sum += distanceAt(knots, t + w * ((2 * k - 5) / 6));
  return sum / 6;
}

// ------------------------------------------------------------------ lifts

export type RidePhase = 'BOARDING' | 'MOVING' | 'LEAVING';

/** When each part of a ride ends, in minutes from its start, and how far the vehicle drives on and off. */
export interface LiftPhases {
  /** On the platform, then the gate is shut. */
  board: number;
  shut: number;
  /** Arrived above, gate open, turned round to drive off. */
  up: number;
  open: number;
  turned: number;
  total: number;
  on: number;
  off: number;
}

const flat = (a: Point3, b: Point3) => Math.hypot(b[0] - a[0], b[2] - a[2]);

/**
 * The parts of a ride along its path (where it waits, the gate, the platform below, the platform above, the gate
 * above). Driving on and off share the time the doors, the travel and the turn leave, by how far each goes, so both
 * are driven at the same speed.
 */
export function liftPhases(path: readonly Point3[]): LiftPhases {
  const [p0, p1, p2, p3, p4] = path as [Point3, Point3, Point3, Point3, Point3];
  const on = flat(p0, p1) + flat(p1, p2);
  const off = flat(p3, p4);
  const driving = LIFT_TOTAL_MIN - 2 * LIFT_DOOR_MIN - LIFT_TRAVEL_MIN - LIFT_TURN_MIN;
  const board = (driving * on) / Math.max(1e-9, on + off);
  const shut = board + LIFT_DOOR_MIN;
  const up = shut + LIFT_TRAVEL_MIN;
  const open = up + LIFT_DOOR_MIN;
  const turned = open + LIFT_TURN_MIN;
  return { board, shut, up, open, turned, total: LIFT_TOTAL_MIN, on, off };
}

/**
 * Distance driven `t` minutes into a drive of `length` that takes `time`: speeds up, keeps its speed, slows down, as a
 * vehicle does, so its top speed is length / (time - LIFT_ACCEL_MIN).
 */
export function liftDrive(t: number, time: number, length: number): number {
  if (time <= 0) return length;
  const a = Math.min(LIFT_ACCEL_MIN, time / 2);
  const v = length / (time - a);
  const u = Math.min(time, Math.max(0, t));
  if (u < a) return (v * u * u) / (2 * a);
  if (u <= time - a) return (v * a) / 2 + v * (u - a);
  return length - (v * (time - u) ** 2) / (2 * a);
}

/** Top speed driving on or off the lift, metres a minute. */
export function liftTopSpeed(path: readonly Point3[]): number {
  const p = liftPhases(path);
  const a = Math.min(LIFT_ACCEL_MIN, p.board / 2);
  return p.on / (p.board - a);
}

/**
 * What a ride looks like `t` minutes after it began. The vehicle drives on, the gate shuts, the platform carries it up
 * or down without its moving on the platform, the gate opens, the vehicle turns round on the platform and drives off.
 */
export function liftRide(
  path: readonly Point3[],
  heading: number,
  t: number,
  spot: Spot = newSpot(),
): { pos: Point3; heading: number; y: number; phase: RidePhase } {
  const [p0, p1, p2, p3, p4] = path as [Point3, Point3, Point3, Point3, Point3];
  const inward = Math.atan2(p2[2] - p1[2], p2[0] - p1[0]);
  const ph = liftPhases(path);
  if (t < ph.board) {
    const u = clamp01(t / ph.board);
    const p = along([p0, p1, p2], liftDrive(t, ph.board, ph.on), spot);
    const turn = heading + wrapAngle(p.heading - heading) * clamp01(u * 5);
    const h = wrapAngle(turn + wrapAngle(inward - turn) * clamp01(u * 3 - 1.4));
    return { pos: [p.x, p0[1], p.z], heading: h, y: p0[1], phase: 'BOARDING' };
  }
  if (t < ph.open) {
    // Gate shuts, the platform travels with the vehicle standing on it, the gate opens.
    const k = smoothStep(clamp01((t - ph.shut) / LIFT_TRAVEL_MIN));
    const y = p2[1] + (p3[1] - p2[1]) * k;
    return { pos: [p2[0], y, p2[2]], heading: wrapAngle(inward), y, phase: 'MOVING' };
  }
  if (t < ph.turned) {
    const k = smoothStep(clamp01((t - ph.open) / LIFT_TURN_MIN));
    return {
      pos: [p3[0], p3[1], p3[2]],
      heading: wrapAngle(inward + Math.PI * k),
      y: p3[1],
    return { pos: [p2[0], y, p2[2]], heading: wrapAngle(inward + Math.PI * k), y, phase: 'MOVING' };
  }
  const k = smoothStep(clamp01((t - out) / LIFT_BOARD_MIN));
  const pos: Point3 = [p3[0] + (p4[0] - p3[0]) * k, p3[1], p3[2] + (p4[2] - p3[2]) * k];
  return { pos, heading: wrapAngle(inward + Math.PI), y: p3[1], phase: 'LEAVING' };
}

// ------------------------------------------------------------------ what is sent to the web app

/**
 * One thing a vehicle does, as far as where it is goes. A drive is only the part of the way that matters for the
 * time it is sent for; distances count from the start of that part.
 */
export type MotionStep =
  | { kind: 'drive'; path: Point3[]; knots: Knot[]; t0: number; t1: number }
  | { kind: 'turn'; at: Point3; heading: number; to: number; t0: number; t1: number }
  | { kind: 'lift'; path: Point3[]; heading: number; t0: number; t1: number }
  | { kind: 'rest'; at: Point3; heading: number };

/** What a vehicle does from a time on, until the next piece. */
export interface MotionPiece {
  from: number;
  step: MotionStep;
}

/** Where a vehicle is at a time while it does one thing. */
export function stepPose(step: MotionStep, t: number, body: MotionBody, out: Spot): Spot {
  switch (step.kind) {
    case 'drive': {
      const s = t >= step.t1 ? step.knots.at(-1)![1] : smoothDistance(step.knots, t, body.ramp);
      return pose(step.path, s, body.axle, out);
    }
    case 'turn': {
      const [x, y, z] = step.at;
      const k = t >= step.t1 ? 1 : smoothStep(clamp01((t - step.t0) / (step.t1 - step.t0)));
      const heading = k >= 1 ? step.to : wrapAngle(step.heading + wrapAngle(step.to - step.heading) * k);
      return Object.assign(out, { x, y, z, heading });
    }
    case 'lift': {
      if (t >= step.t1) {
        const [p3, p4] = [step.path[3]!, step.path[4]!];
        const heading = Math.atan2(p4[2] - p3[2], p4[0] - p3[0]);
        return Object.assign(out, { x: p4[0], y: p4[1], z: p4[2], heading });
      }
      const on = liftRide(step.path, step.heading, Math.max(0, t - step.t0), out);
      const [x, y, z] = on.pos;
      return Object.assign(out, { x, y, z, heading: on.heading });
    }
    case 'rest': {
      const [x, y, z] = step.at;
      return Object.assign(out, { x, y, z, heading: step.heading });
    }
  }
}

/** The piece that applies at a time: the last one that has begun, or else the first. */
export function pieceAt(pieces: readonly MotionPiece[], t: number): MotionPiece | null {
  let found: MotionPiece | null = pieces[0] ?? null;
  for (const p of pieces) if (p.from <= t + 1e-9) found = p;
  return found;
}

/** Where a vehicle is at a time, or null if nothing is known. */
export function motionAt(
  pieces: readonly MotionPiece[],
  t: number,
  body: MotionBody,
  out: Spot,
): Spot | null {
  const piece = pieceAt(pieces, t);
  return piece ? stepPose(piece.step, t, body, out) : null;
}

/** Containers on board at a time, from points [t, n, t, n, ...] between which the number changes evenly. */
export function cargoAt(cargo: readonly number[], t: number, otherwise: number): number {
  const n = cargo.length / 2;
  if (n === 0) return otherwise;
  if (t <= cargo[0]!) return cargo[1]!;
  for (let i = 1; i < n; i++) {
    const [t1, a1] = [cargo[2 * i]!, cargo[2 * i + 1]!];
    if (t > t1) continue;
    const [t0, a0] = [cargo[2 * i - 2]!, cargo[2 * i - 1]!];
    return t1 > t0 ? a0 + ((a1 - a0) * (t - t0)) / (t1 - t0) : a1;
  }
  return cargo[2 * n - 1]!;
}

/** A part of a path, from `s0` to `s1` metres along it: distances along the part are those along the path less `s0`. */
export function slicePath(path: readonly Point3[], s0: number, s1: number): Point3[] {
  const cum = measure(path);
  const end = (s: number): Point3 => {
    const p = along(path, s, newSpot());
    return [p.x, p.y, p.z];
  };
  const inner = path.filter((_, i) => cum[i]! > s0 + 1e-9 && cum[i]! < s1 - 1e-9);
  return [s0 <= 0 ? path[0]! : end(s0), ...inner, s1 >= lengthOf(path) ? path.at(-1)! : end(s1)];
}

/** Where a vehicle of a message is at a time, and the containers on board: x, y, z, heading, n. */
export function vehicleAt(
  v: Pick<VehicleLive, 'type' | 'motion' | 'cargo' | 'position' | 'heading' | 'aboard'>,
  t: number,
  out: Spot = newSpot(),
): [x: number, y: number, z: number, heading: number, aboard: number] {
  const at = motionAt(v.motion, t, motionBody(v.type), out);
  const aboard = cargoAt(v.cargo, t, v.aboard);
  return at ? [at.x, at.y, at.z, at.heading, aboard] : [...v.position, v.heading, aboard];
}

/** Times of the samples of a message: evenly spread over the time it covers, the first one after its beginning. */
export const sampleTimes = (flow: { samples: number; window: { from: number; to: number } }): number[] =>
  Array.from(
    { length: flow.samples },
    (_, k) => flow.window.from + ((flow.window.to - flow.window.from) * (k + 1)) / flow.samples,
  );
