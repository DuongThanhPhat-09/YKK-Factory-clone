import {
  buildingById,
  type BuildingId,
  FLOOR_Y,
  LANE_Z,
  liftOf,
  departmentById,
  MACHINES,
  processNodeById,
  type ProductId,
  type ProductRouteDto,
  STAGES,
  WAREHOUSES,
} from '@twin/shared';
import { floorY } from '../camera/views';
import { PRODUCT_IDS } from './routes';

export type Point = [number, number, number];

/** The covered lanes on which vehicles cross between the buildings. The scene draws them at these coordinates. */
export const LANES = [
  { from: -38, to: -24 },
  { from: 24, to: 38 },
] as const;
export const LANE = { z: LANE_Z, width: 3.4, roof: 4.6 } as const;

/** Height at which lines are drawn above the floor. */
const ABOVE = 0.6;

export interface NetworkHop {
  key: string;
  from: string;
  to: string;
  /** What is carried. */
  material: string;
  products: ProductId[];
  /** Corner points in scene coordinates. */
  path: Point[];
  length: number;
}

/** A straight stretch. Stretches used by several hops appear once. */
export interface Segment {
  a: Point;
  b: Point;
  products: ProductId[];
  hops: string[];
}

export interface Network {
  hops: NetworkHop[];
  segments: Segment[];
}

/** What a department passes on. Storage passes on whatever the step names. */
const OUTPUT: Record<string, string> = {
  WVG: 'Woven tape',
  DYE: 'Dyed tape',
  SLD: 'Sliders',
  COL1: 'Coil chain',
  COL2: 'Coil chain',
  VIS: 'Plastic chain',
  MET: 'Metal chain',
  PCK: 'Packed zippers',
};
const materialOf = (step: string) => {
  const node = processNodeById.get(step)!;
  return OUTPUT[node.departmentId] ?? node.label;
};

/** Whether the simulation sends one department's output to another, directly or through a store. */
export function feeds(from: string, to: string): boolean {
  const recipes = (dept: string) => {
    const stages = new Set(MACHINES.filter((m) => m.departmentId === dept).map((m) => m.stageId));
    return STAGES.filter((s) => stages.has(s.id)).flatMap((s) => s.recipes);
  };
  const made = new Set(recipes(from).map((r) => r.output));
  for (const w of WAREHOUSES)
    for (const i of w.items)
      if (i.source.kind === 'buffer' && i.sink.kind === 'buffer' && made.has(i.source.buffer))
        made.add(i.sink.buffer);
  return recipes(to).some((r) => r.inputs.some((i) => made.has(i.buffer)));
}

/**
 * Where a stream goes when it ends. A route draws all streams as joining at final assembly, but the simulation
 * may use one earlier: dyed tape becomes part of the chain.
 */
function joinsAt(r: ProductRouteDto, stream: string[]): string[] {
  const dept = (step: string) => processNodeById.get(step)!.departmentId;
  const last = stream.at(-1);
  if (!last || (r.tail[0] && feeds(dept(last), dept(r.tail[0])))) return r.tail.slice(0, 1);
  const other = r.streams
    .filter((s) => s.steps !== stream)
    .flatMap((s) => s.steps)
    .find((x) => feeds(dept(last), dept(x)));
  return other ? [other] : r.tail.slice(0, 1);
}

interface RawHop {
  from: string;
  to: string;
  material: string;
  products: Set<ProductId>;
}

/** Movements between departments. A movement shared by several products is listed once. */
function collect(routes: readonly ProductRouteDto[]): Map<string, RawHop> {
  const out = new Map<string, RawHop>();
  for (const id of PRODUCT_IDS) {
    const r = routes.find((x) => x.id === id);
    if (!r) continue;
    const chains = [...r.streams.map((s) => [...s.steps, ...joinsAt(r, s.steps)]), r.tail];
    for (const steps of chains)
      for (let i = 1; i < steps.length; i++) {
        const from = processNodeById.get(steps[i - 1]!)!.departmentId;
        const to = processNodeById.get(steps[i]!)!.departmentId;
        if (from === to) continue;
        const material = materialOf(steps[i - 1]!);
        const key = `${from}>${to}>${material}`;
        const hop = out.get(key) ?? { from, to, material, products: new Set<ProductId>() };
        hop.products.add(id);
        out.set(key, hop);
      }
  }
  return out;
}

/** Middle of a department, on its floor. */
export function departmentPoint(id: string): Point {
  const d = departmentById.get(id)!;
  const [bx, bz] = buildingById.get(d.buildingId)!.position;
  return [
    bx + (d.zone.x0 + d.zone.x1) / 2,
    floorY(d.buildingId, d.floorId),
    bz + (d.zone.z0 + d.zone.z1) / 2,
  ];
}

/** Side of the lane: stored materials, sliders, and the rest each keep to their own lane. */
const sideOf = (from: string) =>
  departmentById.get(from)!.outputStage === null ? -0.95 : from === 'SLD' ? 0.95 : 0;
const crosses = (h: RawHop) =>
  departmentById.get(h.from)!.buildingId !== departmentById.get(h.to)!.buildingId;

const GROUND = FLOOR_Y + ABOVE;
/** From a department to the level at which it leaves its floor, by lift if that is another one. */
function toGround(dept: string, [x, y, z]: Point, level: number): Point[] {
  const start: Point = [x, y, z];
  const id = departmentById.get(dept)!.buildingId as BuildingId;
  const lift = liftOf(id);
  const to = Math.abs(y - level) < 0.01 ? y : level;
  if (!lift || to === y) return [start];
  const [bx, bz] = buildingById.get(id)!.position;
  return [start, [lift.x + bx, y, z], [lift.x + bx, y, lift.z + bz], [lift.x + bx, to, lift.z + bz]];
}

const round = (n: number) => Math.round(n * 100) / 100;
const same = (a: Point, b: Point) => a.every((v, i) => Math.abs(v - b[i]!) < 0.01);

/**
 * Transport network for the given routes. Lines run along the axes: across the floors, in the goods lifts from floor
 * to floor, and on the lanes between buildings.
 */
export function buildNetwork(routes: readonly ProductRouteDto[]): Network {
  const raw = collect(routes);

  // Each line meets its department at its own port, so that lines do not cover one another. Lines that leave for
  // another building share a port, because they share the way out.
  const ports = new Map<string, string[]>();
  const outPort = (key: string, h: RawHop) => (crosses(h) ? 'out' : `out:${key}`);
  const reserve = (dept: string, port: string) => {
    const list = ports.get(dept) ?? [];
    if (!list.includes(port)) list.push(port);
    ports.set(dept, list);
  };
  for (const [key, h] of raw) {
    reserve(h.from, outPort(key, h));
    reserve(h.to, `in:${key}`);
  }
  const portX = (dept: string, port: string) => {
    const list = ports.get(dept)!;
    return round(departmentPoint(dept)[0] + (list.indexOf(port) - (list.length - 1) / 2) * 1.6);
  };

  const hops = [...raw].map(([key, h]): NetworkHop => {
    const [, ay, az] = departmentPoint(h.from);
    const [, by, bz] = departmentPoint(h.to);
    const ax = portX(h.from, outPort(key, h));
    const bx = portX(h.to, `in:${key}`);
    const z = LANE.z + sideOf(h.from);
    const start: Point = [ax, ay + ABOVE, az];
    const end: Point = [bx, by + ABOVE, bz];
    const down = toGround(h.from, start, crosses(h) ? GROUND : by + ABOVE);
    const up = crosses(h) ? toGround(h.to, end, GROUND).reverse() : [end];
    const a = down.at(-1)!;
    const b = up[0]!;
    const middle: Point[] = crosses(h)
      ? [
          [a[0], GROUND, z],
          [b[0], GROUND, z],
        ]
      : [[b[0], b[1], a[2]]];
    const path = [...down, ...middle, ...up].filter((p, i, all) => i === 0 || !same(p, all[i - 1]!));
    const length = path.slice(1).reduce((n, p, i) => n + dist(p, path[i]!), 0);
    return { key, from: h.from, to: h.to, material: h.material, products: [...h.products], path, length };
  });
  return { hops, segments: mergeSegments(hops) };
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Splits overlapping stretches where lines join or part, so that each piece is drawn once. */
function mergeSegments(hops: NetworkHop[]): Segment[] {
  interface Span {
    lo: number;
    hi: number;
    hop: NetworkHop;
  }
  const lines = new Map<string, { axis: 0 | 1 | 2; sign: 1 | -1; at: Point; spans: Span[] }>();
  for (const hop of hops)
    for (let i = 1; i < hop.path.length; i++) {
      const a = hop.path[i - 1]!;
      const b = hop.path[i]!;
      const axis = ([0, 1, 2] as const).find((k) => Math.abs(a[k] - b[k]) > 0.01)!;
      const sign = b[axis] > a[axis] ? 1 : -1;
      const key = [axis, sign, ...a.map((v, k) => (k === axis ? '*' : v.toFixed(2)))].join();
      const line = lines.get(key) ?? { axis, sign, at: a, spans: [] };
      line.spans.push({ lo: Math.min(a[axis], b[axis]), hi: Math.max(a[axis], b[axis]), hop });
      lines.set(key, line);
    }
  const out: Segment[] = [];
  for (const { axis, sign, at, spans } of lines.values()) {
    const cuts = [...new Set(spans.flatMap((s) => [round(s.lo), round(s.hi)]))].sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1]!;
      const hi = cuts[i]!;
      const mid = (lo + hi) / 2;
      const on = spans.filter((s) => s.lo < mid && s.hi > mid).map((s) => s.hop);
      if (on.length === 0) continue;
      const end = (v: number): Point => [0, 1, 2].map((k) => (k === axis ? v : at[k]!)) as Point;
      out.push({
        a: end(sign > 0 ? lo : hi),
        b: end(sign > 0 ? hi : lo),
        products: PRODUCT_IDS.filter((p) => on.some((h) => h.products.includes(p))),
        hops: on.map((h) => h.key),
      });
    }
  }
  return out;
}

/** Hops that use a lane, whichever way. */
export function hopsOnLane(hops: readonly NetworkHop[], lane: (typeof LANES)[number]): NetworkHop[] {
  const mid = (lane.from + lane.to) / 2;
  return hops.filter((h) => h.path.some((p, i) => i > 0 && (p[0] - mid) * (h.path[i - 1]![0] - mid) < 0));
}

/** Writes the point at a distance along a path to `out`. */
export function pointAlong(
  path: readonly Point[],
  distance: number,
  out: { set: (x: number, y: number, z: number) => void },
): void {
  let left = distance;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const step = dist(a, b);
    if (left <= step || i === path.length - 1) {
      const t = Math.min(1, left / step);
      out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
      return;
    }
    left -= step;
  }
}
