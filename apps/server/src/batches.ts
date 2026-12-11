import {
  type BatchDetailDto,
  type BatchDto,
  type BatchPage,
  type BatchStatus,
  type FlowEventDto,
  MACHINES,
  type MaterialType,
  type ProductId,
  stagesAfter,
  type TraceLink,
  type TraceNode,
} from '@twin/shared';
import type { MaterialBatch, Prisma, ProductionEvent } from '@prisma/client';
import type { Db } from './db';
import { type SimulationEngine, SimulationError } from './engine/engine';
import { batchDto } from './engine/flow-view';
import type { BatchRt } from './engine/state';

const MAX_DEPTH = 24;
/** Batches followed per step. Every branch keeps its largest contributor before any gets a second one. */
const MAX_PER_STEP = 14;
const FINAL = ['COMPLETED', 'REJECTED'];
const CHUNK = 400;

const fromRow = (r: MaterialBatch): BatchDto =>
  batchDto({
    id: r.id,
    mat: r.material as MaterialType,
    prod: r.product as ProductId | null,
    unit: r.unit,
    qty: r.quantity,
    held: 0,
    qty0: r.initialQuantity,
    rejected: r.rejected,
    status: r.status as BatchStatus,
    at: r.machineId,
    dest: r.destination,
    buf: r.buffer,
    slot: r.slot,
    stage: r.stage,
    created: r.createdMinute,
    updated: r.updatedMinute,
  });

export const eventDto = (e: ProductionEvent): FlowEventDto => ({
  ...e,
  type: e.type as FlowEventDto['type'],
  related: e.related ? e.related.split(',') : [],
});

export interface BatchQuery {
  search?: string;
  status?: string;
  material?: string;
  product?: string;
  departmentId?: string;
  /** Include batches that are used up, shipped or scrapped. */
  all?: boolean;
  limit?: number;
}

export async function findBatches(db: Db, q: BatchQuery): Promise<BatchPage> {
  const where: Prisma.MaterialBatchWhereInput = {
    ...(q.search ? { id: { contains: q.search.trim().toUpperCase() } } : {}),
    ...(q.status
      ? { status: q.status }
      : // A search by id also finds batches that are gone.
        q.all || q.search
        ? {}
        : { status: { notIn: FINAL } }),
    ...(q.material ? { material: q.material } : {}),
    ...(q.product ? { product: q.product } : {}),
    ...(q.departmentId
      ? { machineId: { in: MACHINES.filter((m) => m.departmentId === q.departmentId).map((m) => m.id) } }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.materialBatch.count({ where }),
    db.materialBatch.findMany({
      where,
      orderBy: [{ updatedMinute: 'desc' }, { id: 'desc' }],
      take: q.limit ?? 60,
    }),
  ]);
  return { total, batches: rows.map(fromRow) };
}

/** Everything that went into a batch, or everything made from it. */
async function trace(
  db: Db,
  id: string,
  direction: 'back' | 'forward',
): Promise<{ levels: Map<string, number>; links: TraceLink[]; truncated: boolean }> {
  const levels = new Map<string, number>();
  const links: TraceLink[] = [];
  let layer = [id];
  let truncated = false;
}
