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
