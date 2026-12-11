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
