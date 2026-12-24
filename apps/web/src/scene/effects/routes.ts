import {
  departmentById,
  findPath,
  footprintRect,
  type MachineDef,
  type MachinePlacement,
  MACHINES,
  processNodeById,
  type ProductId,
  type ProductRouteDto,
  type Rect,
  STAGES,
  stopSpot,
  WAREHOUSES,
} from '@twin/shared';

const deptOf = (step: string) => processNodeById.get(step)!.departmentId;

/** Departments a product passes through, in route order. */
export function routeDepartments(r: ProductRouteDto): string[] {
  return [...new Set([...r.streams.flatMap((s) => s.steps), ...r.tail].map(deptOf))];
}

/** The two coil floors share one route; a product route names only the first. */
const sameDept = (id: string) => (id === 'COL2' ? 'COL1' : id);
export const onRoute = (departments: ReadonlySet<string>, departmentId: string) =>
  departments.has(departmentId) || departments.has(sameDept(departmentId));

export interface Link {
  key: string;
  from: MachineDef;
  to: MachineDef;
  color: string;
  /** Corner points on the floor, in metres. */
  path: [number, number][];
  length: number;
}

/** Length of the axis-aligned segment p-q that lies inside a rectangle. */
function inside(p: [number, number], q: [number, number], r: Rect): number {
  const x0 = Math.max(Math.min(p[0], q[0]), r.x0);
  const x1 = Math.min(Math.max(p[0], q[0]), r.x1);
  const z0 = Math.max(Math.min(p[1], q[1]), r.z0);
  const z1 = Math.min(Math.max(p[1], q[1]), r.z1);
  return x1 < x0 || z1 < z0 ? 0 : x1 - x0 + (z1 - z0);
}

/**
 * Right-angled floor path between two machines. Of the simple paths that leave and enter across a gap, it takes
 * the one that crosses the fewest other machines.
 */
export function floorPath(a: Rect, b: Rect, others: readonly Rect[] = []): [number, number][] {
  const M = 0.3;
  const clear = others.map((r): Rect => ({ x0: r.x0 - 0.5, z0: r.z0 - 0.5, x1: r.x1 + 0.5, z1: r.z1 + 0.5 }));
  let best: { cost: number; path: [number, number][] } = { cost: Infinity, path: [] };
  for (const alongX of [true, false]) {
    // Work in (along, across) coordinates, then swap back.
    const flip = (r: Rect) => (alongX ? r : { x0: r.z0, x1: r.z1, z0: r.x0, z1: r.x1 });
    const [p, q] = [flip(a), flip(b)];
    const gap = Math.max(q.x0 - p.x1, p.x0 - q.x1);
    if (gap < 0.2) continue;
    const s = q.x0 > p.x1 ? 1 : -1;
    const from = s > 0 ? p.x1 + M : p.x0 - M;
    const to = s > 0 ? q.x0 - M : q.x1 + M;
    const pz = (p.z0 + p.z1) / 2;
    const qz = (q.z0 + q.z1) / 2;
    const span = Math.abs(to - from);
    for (const t of [0.5, 1 - 0.9 / Math.max(1.8, span), 0.9 / Math.max(1.8, span), 0.35, 0.65]) {
      const mid = from + (to - from) * t;
      const raw: [number, number][] = [
        [from, pz],
        [mid, pz],
        [mid, qz],
        [to, qz],
      ];
      const path = (alongX ? raw : raw.map(([x, z]): [number, number] => [z, x])).filter((c, i, all) => {
        const before = all[i - 1];
        return !before || Math.hypot(c[0] - before[0], c[1] - before[1]) > 0.05;
      });
      let cost = Math.abs(pz - qz) * 0.02 + Math.abs(t - 0.5) * 0.01 - gap * 0.01;
      for (let i = 1; i < path.length; i++) for (const r of clear) cost += inside(path[i - 1]!, path[i]!, r);
      if (cost < best.cost) best = { cost, path };
    }
  }
  if (best.path.length > 1) return best.path;
  // Touching or overlapping machines: a direct line.
  return [
    [(a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2],
    [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2],
  ];
}

/** Links between machines on a floor. They follow the simulated process graph, so they survive layout changes. */
export function buildLinks(floorId: string, place: Record<string, MachinePlacement>): Link[] {
  const here = MACHINES.filter((m) => m.floorId === floorId);
  const at = (m: MachineDef): MachinePlacement =>
    place[m.id] ?? { machineId: m.id, x: m.x, z: m.z, rotation: m.rotation };
  const nearest = (m: MachineDef, list: MachineDef[]) => {
    const dist = (y: MachineDef) => Math.hypot(at(y).x - at(m).x, at(y).z - at(m).z);
    return list.reduce((best, x) => (dist(x) < dist(best) ? x : best));
  };
  const pairs = new Map<string, [MachineDef, MachineDef]>();
  const pair = (a: MachineDef, b: MachineDef) => pairs.set(`${a.id}>${b.id}`, [a, b]);
  const onStages = (ids: string[]) => here.filter((m) => ids.includes(m.stageId));
  const producers = (buffer: string) =>
    onStages(STAGES.filter((s) => s.recipes.some((r) => r.output === buffer)).map((s) => s.id));
  const consumers = (buffer: string) =>
    onStages(
      STAGES.filter((s) => s.recipes.some((r) => r.inputs.some((i) => i.buffer === buffer))).map((s) => s.id),
    );
  for (const s of STAGES)
    for (const r of s.recipes) {
      const from = producers(r.output);
      const to = consumers(r.output);
      if (from.length === 0 || to.length === 0) continue;
      for (const m of from) pair(m, nearest(m, to));
      for (const m of to) pair(nearest(m, from), m);
    }
  for (const w of WAREHOUSES) {
    const crane = here.find((m) => m.id === w.machineId);
    if (!crane) continue;
    for (const i of w.items) {
      if (i.source.kind === 'buffer') producers(i.source.buffer).forEach((m) => pair(m, crane));
      if (i.sink.kind === 'buffer') consumers(i.sink.buffer).forEach((m) => pair(crane, m));
    }
  }
  return [...pairs].map(([key, [from, to]]) => {
    const others = here.filter((m) => m !== from && m !== to).map((m) => footprintRect(at(m)));
    const path =
      findPath(floorId, stopSpot(from.id, 'out', place), stopSpot(to.id, 'in', place), place) ??
      floorPath(footprintRect(at(from)), footprintRect(at(to)), others);
    const length = path
      .slice(1)
      .reduce((n, p, i) => n + Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]), 0);
    return { key, from, to, color: departmentById.get(from.departmentId)!.color, path, length };
  });
}

/** Marks what all products have in common. */
export const SHARED_COLOR = '#ffd84d';
export const PRODUCT_IDS: ProductId[] = ['coil', 'plastic', 'metal'];
