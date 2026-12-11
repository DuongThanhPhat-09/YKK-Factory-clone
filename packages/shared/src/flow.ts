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

export const MATERIAL_TYPES = [
  'YARN',
  'WOVEN_TAPE',
  'DYED_TAPE',
  'PLASTIC_MATERIAL',
  'COIL_ELEMENTS',
  'VISLON_ELEMENTS',
  'METAL_MATERIAL',
  'METAL_ELEMENTS',
  'SLIDER_COMPONENTS',
  'SLIDER',
  'ZIPPER_CHAIN',
  'ASSEMBLED_ZIPPER',
  'INSPECTED_ZIPPER',
  'PACKAGED_ZIPPER',
] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number];
export type Unit = 'kg' | 'm' | 'pcs';

export interface MaterialDef {
  id: MaterialType;
  name: string;
  unit: Unit;
  kind: 'raw' | 'intermediate' | 'finished';
}

const mat = (id: MaterialType, name: string, unit: Unit, kind: MaterialDef['kind']): MaterialDef => ({
  id,
  name,
  unit,
  kind,
});
