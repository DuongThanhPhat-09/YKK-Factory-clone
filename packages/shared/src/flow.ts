/**
 * Material flow model: what is moved, in which lots, and where each kind of stock waits.
 * Every quantity is fictional. Nothing here describes a real process, recipe or capacity.
 */
import { departmentById, MACHINES, machineById, PROFILES } from './plant';
import {
  BUFFERS,
  bufferById,
  type ProductId,
  PRODUCTS,
  type Recipe,
  type StageDef,
  STAGES,
  WAREHOUSES,
  type WarehouseItemDef,
} from './process';
import type { BuildingId, MachineStatus } from './types';
import type { MotionPiece } from './motion';
import type { VehicleStatus, VehicleType } from './vehicles';
