import {
  type BatchDto,
  type BottleneckCause,
  type BatchStatus,
  bufferMaterial,
  buildingById,
  BUILDINGS,
  bufferUsers,
  containersFor,
  DECK_Y,
  dockSpot,
  type FlowLive,
  INSPECTION_STAGES,
  machineById,
  materialById,
  type MaterialType,
  type PlacementMap,
  type Point3,
  type ProductId,
  stackSpot,
  standCount,
  standSpot,
  type TransportLive,
  transportPath,
} from '@twin/shared';
import { floorY } from '../camera/views';
import type { GoodsKind } from './goods';

/** The containers of one batch at one place. Spots are scene coordinates of the middle of each underside. */
export interface Standing {
  batchId: string;
  kind: GoodsKind;
  product: ProductId | null;
  floorId: string | null;
  color: string;
  spots: Point3[];
}

export const CATEGORY = {
  raw: '#3b82f6',
  intermediate: '#22d3ee',
  finished: '#22c55e',
  waiting: '#f97316',
  rejected: '#ef4444',
} as const;

/** Colour code of the material flow view. */
export function categoryColor(material: MaterialType, status: BatchStatus): string {
  if (status === 'REJECTED') return CATEGORY.rejected;
  if (status === 'WAITING' || status === 'BLOCKED') return CATEGORY.waiting;
  return CATEGORY[materialById.get(material)!.kind];
}

export interface FlowFilter {
  product: ProductId | null;
  material: MaterialType | null;
  status: BatchStatus | null;
  departmentId: string | null;
  search: string;
}
export const NO_FILTER: FlowFilter = {
  product: null,
  material: null,
  status: null,
  departmentId: null,
  search: '',
};
