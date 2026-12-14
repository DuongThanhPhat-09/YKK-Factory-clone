/**
 * Road trucks: how they drive in through the gate, back up to a dock and leave again. The simulation and the 3D view
 * use the same paths, so a truck is drawn where the simulation has it. The site and its traffic are fictional.
 */
import { BAY_PALLETS, type DockId, DOCKS, truckBayX } from './nav';

export type TruckPhase = 'ARRIVING' | 'DOCKED' | 'HANDLING' | 'LEAVING';

/** Minutes for each movement: about 12 km/h as the visual simulation shows it, a pace for a factory yard. */
export const TRUCK_ARRIVE_MIN = 6;
export const TRUCK_LEAVE_MIN = 5;
/** Minutes to move one pallet between a truck and the dock. */
export const PALLET_HANDLING_MIN = 1.5;
/** Share of an arrival that is driven forwards; the rest is backing up. */
const FORWARD = 0.78;

/** Length of a truck from its middle to the bumper and to the back of its box, and half its width. */
export const TRUCK = { front: 5.6, rear: 5, half: 1.32 } as const;
/** From a dock's handling place to the back of a truck, and to its middle. */
export const TRUCK_REAR = 2.5;
/** From the middle of a truck back to its rear axle. The rear axle is what follows a line; the cab swings ahead of it. */
const AXLE = 3.3;
const PARKED = TRUCK_REAR + TRUCK.rear - AXLE;

/** Traffic keeps to the right. Lanes of the gate road (x), of the yard road and of the public road (z). */
const LANE = {
  in: 5,
  out: -1,
  west: 40,
  turn: 41,
  east: 43.5,
  publicIn: 82,
  publicOut: 88,
  end: 146,
} as const;

type P = readonly [x: number, z: number];
interface Line {
  points: P[];
  /** Metres from the start at each point. */
  at: number[];
  length: number;
}

/** A line through corners, each rounded over up to `r` metres on either side, and the first over `first`. */
function line(corners: P[], r: number, first = r): Line {
  const points: P[] = [corners[0]!];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, p, b] = [corners[i - 1]!, corners[i]!, corners[i + 1]!];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(i === 1 ? first : r, la / 2, lb / 2);
    const s: P = [p[0] + ((a[0] - p[0]) * k) / la, p[1] + ((a[1] - p[1]) * k) / la];
    const e: P = [p[0] + ((b[0] - p[0]) * k) / lb, p[1] + ((b[1] - p[1]) * k) / lb];
    for (let n = 0; n <= 16; n++) {
      const t = n / 16;
      const u = 1 - t;
      points.push([
        u * u * s[0] + 2 * u * t * p[0] + t * t * e[0],
        u * u * s[1] + 2 * u * t * p[1] + t * t * e[1],
      ]);
    }
  }
  points.push(corners.at(-1)!);
  const at = [0];
  points.forEach((p, i) => {
    if (i > 0) at.push(at[i - 1]! + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]));
  });
  return { points, at, length: at.at(-1)! };
}

/** Where the line is `d` metres along, and which way it goes there. */
function along(l: Line, d: number): { x: number; z: number; dx: number; dz: number } {
  let i = 1;
  while (i < l.points.length - 1 && l.at[i]! < d) i++;
  const [a, b] = [l.points[i - 1]!, l.points[i]!];
  const len = l.at[i]! - l.at[i - 1]! || 1;
  const t = Math.min(1, Math.max(0, (d - l.at[i - 1]!) / len));
  return {
    x: a[0] + (b[0] - a[0]) * t,
    z: a[1] + (b[1] - a[1]) * t,
    dx: (b[0] - a[0]) / len,
    dz: (b[1] - a[1]) / len,
  };
}

interface Way {
  inward: Line;
  back: Line;
  outward: Line;
}
const ways = new Map<string, Way>();
function wayOf(dock: DockId, bay: number): Way {
  const key = `${dock}${bay}`;
  let way = ways.get(key);
  if (!way) {
    const x = truckBayX(dock, bay);
    const z = DOCKS[dock][2] + PARKED;
    const east = dock === 'DOCK';
    // It passes its bay, stops, and backs in.
    const pass = x + (east ? 17 : -17);
    const road = east ? LANE.east : LANE.west;
    const away = east ? LANE.west : LANE.east;
    // Out past the truck beside it before it turns, and only then into its lane.
    const side = east ? -1 : 1;
    way = {
      inward: line(
        [
          [LANE.end, LANE.publicIn],
          [LANE.in, LANE.publicIn],
          [LANE.in, road],
          [pass, road],
        ],
        10,
      ),
      back: line(
        [
          [pass, road],
          [x, road],
          [x, z],
        ],
        11,
      ),
      outward: line(
        [
          [x, z],
          [x, LANE.turn],
          [x + side * 16, LANE.turn],
          [x + side * 34, away],
          [LANE.out, away],
          [LANE.out, LANE.publicOut],
          [LANE.end, LANE.publicOut],
        ],
        9,
        6.5,
      ),
    };
    ways.set(key, way);
  }
  return way;
}

/** Distance covered for a share of the time, with a smooth start (`a`) and stop (`b`), as shares of the time. */
function eased(t: number, a: number, b: number): number {
  const total = 1 - (a + b) / 2;
  if (t <= a) return a > 0 ? (t * t) / (2 * a) / total : 0;
  if (t >= 1 - b) return 1 - (b > 0 ? ((1 - t) * (1 - t)) / (2 * b) / total : 0);
  return (t - a / 2) / total;
}

export interface TruckPose {
  x: number;
  z: number;
  /** Direction the cab faces, as an angle from +x towards +z. */
  heading: number;
  /** Metres covered so far in this movement, for the wheels; less while it backs up. */
  rolled: number;
}

/** A truck whose rear axle is at a point of a line, driving the way the line goes, or backing along it. */
function poseOn(l: Line, d: number, way: 1 | -1, rolled: number): TruckPose {
  const { x, z, dx, dz } = along(l, d);
  const heading = Math.atan2(way * dz, way * dx);
  return { x: x + Math.cos(heading) * AXLE, z: z + Math.sin(heading) * AXLE, heading, rolled };
}

export function truckPose(dock: DockId, bay: number, phase: TruckPhase, progress: number): TruckPose {
  const way = wayOf(dock, bay);
  const p = Math.min(1, Math.max(0, progress));
  if (phase === 'LEAVING') {
    const d = eased(p, 0.22, 0) * way.outward.length;
    return poseOn(way.outward, d, 1, d);
  }
  if (phase === 'ARRIVING' && p < FORWARD) {
    const d = eased(p / FORWARD, 0, 0.3) * way.inward.length;
    return poseOn(way.inward, d, 1, d);
  }
  // A moment at rest before it backs up.
  const t = phase === 'ARRIVING' ? Math.max(0, (p - FORWARD) / (1 - FORWARD) - 0.08) / 0.92 : 1;
  const d = eased(t, 0.25, 0.35) * way.back.length;
  return poseOn(way.back, d, -1, way.inward.length - d);
}

/** Metres that trucks keep between them. */
const CLEARANCE = 0.4;
/** Whether the outlines of two trucks come closer than that. */
export function trucksClash(a: TruckPose, b: TruckPose): boolean {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 2 * TRUCK.front + 3) return false;
  const length = (TRUCK.front + TRUCK.rear) / 2;
  // Two rectangles are apart if they are along one of their four sides.
  const box = (p: TruckPose) => {
    const [c, s] = [Math.cos(p.heading), Math.sin(p.heading)];
    const ahead = (TRUCK.front - TRUCK.rear) / 2;
    return { c, s, x: p.x + c * ahead, z: p.z + s * ahead };
  };
  const [p, q] = [box(a), box(b)];
  const [dx, dz] = [q.x - p.x, q.z - p.z];
  const reach = (o: typeof p, x: number, z: number) =>
    length * Math.abs(o.c * x + o.s * z) + TRUCK.half * Math.abs(o.c * z - o.s * x);
  return [
    [p.c, p.s],
    [-p.s, p.c],
    [q.c, q.s],
    [-q.s, q.c],
  ].every(([x, z]) => Math.abs(dx * x! + dz * z!) < reach(p, x!, z!) + reach(q, x!, z!) + CLEARANCE);
}

/** Floor of a truck's box, and how far into it the pallets of the two rows stand, from its back. */
export const TRUCK_BED = 1;
const DEPTH = [2.5, 1] as const;
/** Middle of the tail lift, from the handling place of the dock, and what it carries pallets up from. */
export const TAIL_LIFT = { at: TRUCK_REAR - 0.75, depth: 1.45 } as const;
/** Shares of the time to move a pallet: to the tail lift, up, into the box, and the lift back down. */
const STEPS = [0.28, 0.5, 0.86] as const;

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

/**
 * Where a pallet is while it is moved between its place on the dock and a truck, and how high the tail lift stands:
 * `k` is its place in the bay and `t` runs from 0 on the dock to 1 in the truck. Backwards for unloading.
 */
export function palletPath(
  dock: DockId,
  bay: number,
  k: number,
  t: number,
): { x: number; y: number; z: number; lift: number } {
  const z0 = k % BAY_PALLETS < 2 ? 0.5 : -0.8;
  const end = TRUCK_REAR + DEPTH[k % BAY_PALLETS < 2 ? 0 : 1];
  const [a, b, c] = STEPS;
  const there = smooth(t / a);
  const up = smooth((t - a) / (b - a));
  const inside = smooth((t - b) / (c - b));
  return {
    x: truckBayX(dock, bay) + (k % 2 === 0 ? -0.625 : 0.625),
    y: TRUCK_BED * up,
    z: DOCKS[dock][2] + z0 + (TAIL_LIFT.at - z0) * there + (end - TAIL_LIFT.at) * inside,
    lift: TRUCK_BED * (up - smooth((t - c) / (1 - c))),
  };
}

/** Pallet that is being moved, and how far along its path it is, for the progress of the handling of a bay. */
export function handlingAt(dock: DockId, progress: number): { k: number; t: number } {
  const p = Math.min(BAY_PALLETS - 1e-9, Math.max(0, progress) * BAY_PALLETS);
  const n = Math.floor(p);
  // Loading: the front row goes in first. Unloading: the other way round.
  return dock === 'DOCK' ? { k: n, t: p - n } : { k: BAY_PALLETS - 1 - n, t: 1 - (p - n) };
}
