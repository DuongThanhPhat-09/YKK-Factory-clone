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
