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
}
