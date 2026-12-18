import {
  type BuildingDef,
  buildingById,
  type BuildingId,
  BUILDINGS,
  footprintRect,
  type MachinePlacement,
  MACHINES,
  PROFILES,
} from '@twin/shared';
import { floorY } from './views';

/*
 * Keeps the camera out of walls, columns, machines and racks. Everything solid is taken as a box, axis-aligned in the
 * scene: a few dozen per floor, tested against one ray from the point looked at toward the camera. That is far cheaper
 * than testing the drawn geometry, and steadier, since the boxes have no small parts to catch on.
 *
 * The rule is that the camera does not pass through a box, whichever way it moves. On the side of the point it looks
 * at, it stops at the box as it backs away or turns around. On the far side, as from outside a building whose near
 * wall is cut away, it stops at the box as it comes closer. Inside one, as after a move that was not its own, it is
 * brought out smoothly toward the point it looks at. Views that are set, from the presets, are left as they are.
 */

export interface Collider {
  min: [number, number, number];
  max: [number, number, number];
  /** The walls of the open floor with the columns along them, a machine or rack on it, or a closed building. */
  kind: 'wall' | 'machine' | 'building';
}

/** Room kept between the camera and a surface, in metres. More than the nearest the near plane comes. */
export const MARGIN = 0.35;
/**
 * Thickness of a wall as a collider, inward from its line: it takes in the columns (0.62 m) and cabinets (0.73 m) that
 * stand along it, and no more, so that the camera can come as close to them as to a machine.
 */
export const WALL_DEPTH = 0.8;
/**
 * Higher up, the services run along the walls further out: cable trays to 1.27 m, pipes to 0.9 m, from SERVICES_Y up,
 * and the knee braces of the columns under the eaves. Above that height the wall is this thick.
 */
export const SERVICES_DEPTH = 1.3;
export const SERVICES_Y = 4.2;
/** Height of the inner walls of a floor (see building/Shell). */
export const WALL_HEIGHT = 6.6;

type V = readonly [number, number, number];

const box = (
  kind: Collider['kind'],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
) => ({ kind, min: [x0, y0, z0], max: [x1, y1, z1] }) as Collider;

/** The four walls of an open floor, and its machines and racks, in scene coordinates. */
export function floorColliders(floorId: string, placements: Record<string, MachinePlacement>): Collider[] {
  const b = buildingById.get(floorId.slice(0, 2) as BuildingId)!;
  const y = floorY(b.id, floorId);
  const [cx, cz] = b.position;
  const [hw, hd] = [b.width / 2, b.depth / 2];
  const top = y + WALL_HEIGHT;
  const out = 0.4;
  const list: Collider[] = [];
  // Each wall twice: thin where the columns and cabinets stand, thicker where the services run above them.
  for (const [y0, y1, t] of [
    [y - 0.3, y + SERVICES_Y, WALL_DEPTH],
    [y + SERVICES_Y, top, SERVICES_DEPTH],
  ] as const) {
    list.push(
      box('wall', cx - hw - out, y0, cz - hd - out, cx + hw + out, y1, cz - hd + t),
      box('wall', cx - hw - out, y0, cz + hd - t, cx + hw + out, y1, cz + hd + out),
      box('wall', cx - hw - out, y0, cz - hd - out, cx - hw + t, y1, cz + hd + out),
      box('wall', cx + hw - t, y0, cz - hd - out, cx + hw + out, y1, cz + hd + out),
    );
  }
  for (const m of MACHINES) {
    if (m.floorId !== floorId) continue;
    const r = footprintRect(placements[m.id] ?? { machineId: m.id, x: m.x, z: m.z, rotation: m.rotation });
    const h = Math.min(PROFILES[m.type].height, b.floorHeight - 0.4);
    list.push(box('machine', cx + r.x0, y, cz + r.z0, cx + r.x1, y + h, cz + r.z1));
  }
  return list;
}

/** Each building as one block, for the camera outside. The one whose floor is open is left out: it is cut open. */
export function buildingColliders(open: BuildingId | null): Collider[] {
  return BUILDINGS.filter((b: BuildingDef) => b.id !== open).map((b) => {
    const [cx, cz] = b.position;
    const h = b.floors.length * b.floorHeight + 1.2;
    return box('building', cx - b.width / 2, 0, cz - b.depth / 2, cx + b.width / 2, h, cz + b.depth / 2);
  });
}

/** Whether `p` lies inside `c`, grown by `grow` on every side. */
export const inside = (p: V, c: Collider, grow = 0) =>
  p[0] > c.min[0] - grow &&
  p[0] < c.max[0] + grow &&
  p[1] > c.min[1] - grow &&
  p[1] < c.max[1] + grow &&
  p[2] > c.min[2] - grow &&
  p[2] < c.max[2] + grow;

/** Where a ray from `o` along `d` (of length 1) runs through `c`, grown by `grow`: from, to, or null if it misses. */
export function span(o: V, d: V, c: Collider, grow = 0): [number, number] | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const lo = c.min[i]! - grow;
    const hi = c.max[i]! + grow;
    if (Math.abs(d[i]!) < 1e-9) {
      if (o[i]! <= lo || o[i]! >= hi) return null;
      continue;
    }
    let a = (lo - o[i]!) / d[i]!;
    let b = (hi - o[i]!) / d[i]!;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t1 > 0 ? [t0, t1] : null;
}

/** The distance the camera is drawn at, kept from one frame to the next. */
export interface Arm {
  /** Distance from the target in the last frame. */
  shown: number;
  /** Whether it was where the controls wanted it, so that it follows them without delay. */
  free: boolean;
  /** Target and direction in the last frame. */
  target?: [number, number, number];
  dir?: [number, number, number];
}

/** A target that moves this far, or a direction that turns this much (cosine), from one frame to the next has been set. */
export const JUMP = 0.6;
export const TURN = Math.cos(0.25);

/** Rates, per second, at which the camera is brought out of something, and goes back to where it is wanted. */
export const IN_RATE = 10;
export const OUT_RATE = 2.5;

/**
 * The distance from `target` along `dir` (of length 1, toward the camera) to draw the camera at, for a camera the
 * controls want `want` away. Boxes that hold the target are left out: it is looked at from inside them, as a machine is
 * close up. Changes `arm` and returns the distance.
 */
export function follow(
  arm: Arm,
  target: V,
  dir: V,
  want: number,
  colliders: readonly Collider[],
  dt: number,
): number {
  // A view that was set rather than reached is taken as it is: the last frame says nothing about its way there.
  const was = arm.target;
  const turned = arm.dir ? dir[0] * arm.dir[0] + dir[1] * arm.dir[1] + dir[2] * arm.dir[2] < TURN : true;
  const fresh =
    !was || Math.hypot(target[0] - was[0], target[1] - was[1], target[2] - was[2]) > JUMP || turned;
  if (fresh) {
    arm.shown = want;
    arm.free = true;
  }
  // Which side of each box the camera was on is read from the last frame's ray, so that turning around the target
  // does not carry it through a box the ray now meets: it was in front of that box, and stays in front.
  const from: V = fresh ? target : was!;
  const along: V = fresh ? dir : arm.dir!;
  arm.target = [target[0], target[1], target[2]];
  arm.dir = [dir[0], dir[1], dir[2]];
  const tol = 0.05;
  let cap = Infinity;
  let floor = 0;
  let out = Infinity;
  for (const c of colliders) {
    if (inside(target, c, MARGIN * 0.5)) continue;
    const s = span(target, dir, c, MARGIN);
    if (!s || s[0] >= Math.max(want, arm.shown)) continue;
    const [t0, t1] = s;
    const p = span(from, along, c, MARGIN);
    if (!p || arm.shown <= p[0] + tol) cap = Math.min(cap, Math.max(t0, 0));
    else if (arm.shown >= p[1] - tol) {
      if (want < t1) floor = Math.max(floor, t1);
    } else out = Math.min(out, Math.max(t0, 0));
  }
  const goal = Math.max(Math.min(want, cap, out), Math.min(floor, cap));
  let next: number;
  if (goal >= arm.shown) {
    // Back to where it is wanted: without delay if it was there, else smoothly. Up to a box behind it, at once.
    next = arm.free || goal === floor ? goal : arm.shown + (goal - arm.shown) * Math.min(1, dt * OUT_RATE);
  } else {
    // Stopped by a box at once; out of one it was in, quickly but not in one jump.
    next = goal === out && out < cap ? arm.shown + (goal - arm.shown) * Math.min(1, dt * IN_RATE) : goal;
  }
  arm.free = Math.abs(next - want) < 1e-3;
  arm.shown = next;
  return next;
}
