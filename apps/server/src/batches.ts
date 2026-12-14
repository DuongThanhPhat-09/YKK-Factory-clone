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
import { type SimulationEngine, SimulationError } from '@twin/shared/engine/engine';
import { batchDto } from '@twin/shared/engine/flow-view';
import type { BatchRt } from '@twin/shared/engine/state';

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
  for (let depth = 1; layer.length > 0; depth++) {
    const found = (
      await Promise.all(
        Array.from({ length: Math.ceil(layer.length / CHUNK) }, (_, i) => {
          const ids = { in: layer.slice(i * CHUNK, (i + 1) * CHUNK) };
          return db.batchLink.findMany({
            where: direction === 'back' ? { childId: ids } : { parentId: ids },
            orderBy: { quantity: 'desc' },
          });
        }),
      )
    ).flat();
    if (found.length > 0 && depth > MAX_DEPTH) {
      truncated = true;
      break;
    }
    const next: string[] = [];
    const taken = new Map<string, number>();
    const ranked = found.map((l) => {
      const near = direction === 'back' ? l.childId : l.parentId;
      const rank = taken.get(near) ?? 0;
      taken.set(near, rank + 1);
      return { l, rank, other: direction === 'back' ? l.parentId : l.childId };
    });
    for (const { l, other } of ranked.sort((a, b) => a.rank - b.rank)) {
      if (!levels.has(other) && other !== id) {
        if (next.length >= MAX_PER_STEP) {
          truncated = true;
          continue;
        }
        levels.set(other, depth);
        next.push(other);
      }
      links.push({ parentId: l.parentId, childId: l.childId, quantity: l.quantity });
    }
    layer = next;
  }
  return { levels, links, truncated };
}

export async function batchDetail(db: Db, engine: SimulationEngine, id: string): Promise<BatchDetailDto> {
  const key = id.trim().toUpperCase();
  if (!/^BATCH-\d{4}-\d{6,}$/.test(key)) throw new SimulationError('Not a valid batch id', 400);
  const row = await db.materialBatch.findUnique({ where: { id: key } });
  // The simulation runs on while the database is read, and may use the batch up. So everything it knows about the
  // batch is read here, in one go.
  const live = engine.state.flow.batches[key];
  if (!live && !row) throw new SimulationError('Unknown batch', 404);
  const nextStages = live && live.status !== 'REJECTED' ? stagesAfter(nextBuffer(engine, live)) : [];
  const batch = live ? batchDto(live) : fromRow(row!);

  const [back, forward, history, quality] = await Promise.all([
    trace(db, key, 'back'),
    trace(db, key, 'forward'),
    db.productionEvent.findMany({ where: { batchId: key }, orderBy: { id: 'asc' }, take: 200 }),
    db.qualityResult.findUnique({ where: { batchId: key } }),
  ]);
  const level = new Map<string, number>([[key, 0]]);
  for (const [x, n] of back.levels) level.set(x, -n);
  for (const [x, n] of forward.levels) if (!level.has(x)) level.set(x, n);
  const rows = await db.materialBatch.findMany({ where: { id: { in: [...level.keys()] } } });
  const nodes: TraceNode[] = rows
    .filter((r) => r.id !== key)
    .map((r) => {
      const active = engine.state.flow.batches[r.id];
      return { batch: active ? batchDto(active) : fromRow(r), level: level.get(r.id)! };
    });
  nodes.push({ batch, level: 0 });
  nodes.sort((a, b) => a.level - b.level || a.batch.id.localeCompare(b.batch.id));
  return {
    batch,
    active: live !== undefined,
    history: history.map(eventDto),
    nodes,
    links: [...back.links, ...forward.links],
    truncated: back.truncated || forward.truncated,
    quality,
    nextStages,
  };
}

/** The stock a batch is in or heads for. Stored pallets go to the stock their store feeds. */
function nextBuffer(engine: SimulationEngine, b: BatchRt): string {
  if (b.buf) return b.buf;
  const item = engine.itemOfBatch(b.id);
  if (item?.sink.kind === 'buffer') return item.sink.buffer;
  // Fully reserved: it becomes part of a job's output.
  const job = Object.values(engine.state.flow.jobs).find((j) => j.inputs.some((i) => i.batch === b.id));
  return job ? (engine.state.flow.batches[job.out]?.buf ?? '') : '';
}
