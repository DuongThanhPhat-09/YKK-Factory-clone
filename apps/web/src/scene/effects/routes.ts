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
