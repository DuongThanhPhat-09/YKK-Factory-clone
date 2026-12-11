import { type Prisma, PrismaClient } from '@prisma/client';
import {
  BATCH_QTY,
  BOM,
  bufferById,
  bufferMaterial,
  BUFFERS,
  bufferUsers,
  BUILDINGS,
  DEFAULT_ROUTES,
  DEPARTMENTS,
  DISCLAIMER,
  INSPECTION_STAGES,
  LINES,
  MACHINES,
  MATERIALS,
  SCENARIOS,
  STAGES,
  transportPlan,
  warehouseById,
  WAREHOUSES,
} from '@twin/shared';
import type { SimulationEngine } from './engine/engine';
import { type BatchRt, BUCKET_MIN, type EngineEvents } from './engine/state';

export type Db = PrismaClient;
export const createDb = (url?: string): Db => new PrismaClient(url ? { datasourceUrl: url } : undefined);

const LIVE_RUN = 'LIVE';
const RETAIN_MIN = 2 * 1440;
/** Jobs, transports and flow events are many, so they are kept for a shorter time. */
export const FLOW_RETAIN_MIN = 480;
const CHUNK = 400;

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
}
