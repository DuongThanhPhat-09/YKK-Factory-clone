import {
  BATCH_QTY,
  type BatchStatus,
  bufferById,
  bufferMaterial,
  bufferProduct,
  BUFFERS,
  bufferUsers,
  type FlowEventType,
  INSPECTION_STAGES,
  inputFor,
  itemMaterial,
  itemProduct,
  type MachineDef,
  machineById,
  MIN_BATCH,
  type Recipe,
  roundQty,
  simTimeToIso,
  type StageDef,
  transportMode,
  transportPlan,
  WAREHOUSES,
  type WarehouseItemDef,
} from '@twin/shared';
import { hashString, nextRandom } from './rng';
import { Fleet, newFleet, newDoors, newLifts, newTrips } from './fleet';
import type { BatchRt, EngineEvents, EngineState, FlowRt, JobRt, TransportRt } from './state';

const EPS = 1e-6;
/** Rejected goods stay visible this long before they are cleared away. */
const REJECT_SHOWN_MIN = 20;
const TRUCK_PALLETS = 4;
export const TRUCK_MIN = 8;
const IO_BUCKETS = 4;
const QUALITY_BUCKETS = 12;
const LEAD_SAMPLES = 20;
const RECENT_EVENTS = 24;

export { TRUCK_PALLETS };
