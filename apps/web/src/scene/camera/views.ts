import {
  buildingById,
  type BuildingId,
  departmentById,
  footprintRect,
  machineById,
  type MachinePlacement,
  MACHINES,
  PROFILES,
} from '@twin/shared';

/** Camera position, then the point it looks at. */
export type View = [number, number, number, number, number, number];
export type Placements = Record<string, MachinePlacement>;

interface Obstacle {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
}

const levelOf = (floorId: string) => Number(floorId.slice(-1));
/** Height of a floor's finished surface in the scene. */
export const floorY = (buildingId: BuildingId, floorId: string) =>
  (levelOf(floorId) - 1) * buildingById.get(buildingId)!.floorHeight + 0.25;

/** Share of the straight line from `from` to `to` that passes through an obstacle. */
export function blocked(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  o: Obstacle,
): number {
  const N = 24;
  let hits = 0;
  // The last stretch belongs to the machine being looked at.
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 0.9;
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    const z = from[2] + (to[2] - from[2]) * t;
    if (y < o.h && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) hits++;
  }
  return hits / N;
}
