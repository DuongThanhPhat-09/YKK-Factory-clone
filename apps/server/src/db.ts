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
import type { SimulationEngine } from '@twin/shared/engine/engine';
import { type BatchRt, BUCKET_MIN, type EngineEvents } from '@twin/shared/engine/state';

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

/** Static plant structure. Idempotent, keeps user-edited layouts and routes. */
export async function seedStructure(db: Db): Promise<void> {
  await db.$transaction(
    async (tx) => {
      await tx.factory.upsert({
        where: { id: 'YNT' },
        create: {
          id: 'YNT',
          name: 'YKK Nhon Trach (conceptual)',
          location: 'Nhon Trach, Dong Nai, Vietnam',
          disclaimer: DISCLAIMER,
        },
        update: {},
      });
      for (const b of BUILDINGS) {
        await tx.building.upsert({
          where: { id: b.id },
          create: { id: b.id, factoryId: 'YNT', name: b.name, focus: b.focus },
          update: { focus: b.focus },
        });
        for (const f of b.floors) {
          await tx.floor.upsert({
            where: { id: f.id },
            create: { id: f.id, buildingId: b.id, level: f.level, name: f.name },
            update: {},
          });
        }
      }
      for (const d of DEPARTMENTS) {
        const data = { floorId: d.floorId, name: d.name, unit: d.unit, source: d.source };
        await tx.department.upsert({ where: { id: d.id }, create: { id: d.id, ...data }, update: data });
      }
      for (const l of LINES) await tx.productionLine.upsert({ where: { id: l.id }, create: l, update: l });
      for (const m of MACHINES) {
        const { x, z, rotation, ...data } = m;
        await tx.machine.upsert({ where: { id: m.id }, create: data, update: data });
        await tx.factoryLayout.upsert({
          where: { machineId: m.id },
          create: { machineId: m.id, x, z, rotation },
          update: {},
        });
      }
      // Default coordinates may change between releases; only user-edited ones are kept.
      for (const m of MACHINES) {
        await tx.factoryLayout.updateMany({
          where: { machineId: m.id, isCustom: false },
          data: { x: m.x, z: m.z, rotation: m.rotation },
        });
      }
      for (const r of DEFAULT_ROUTES) {
        const data = {
          name: r.name,
          disclaimer: r.disclaimer,
          definition: JSON.stringify({ streams: r.streams, tail: r.tail, color: r.color }),
        };
        await tx.productRoute.upsert({ where: { id: r.id }, create: { id: r.id, ...data }, update: {} });
      }
      for (const s of SCENARIOS) {
        const data = { name: s.name, description: s.description, definition: JSON.stringify(s) };
        await tx.simulationScenario.upsert({
          where: { id: s.id },
          create: { id: s.id, ...data },
          update: data,
        });
      }
      await seedFlow(tx);
    },
    { timeout: 60_000 },
  );
}

/** Movements the simulation can make: from each producer of a stock to each user of it. */
function transportRoutes() {
  const pairs = new Map<string, { fromId: string; toId: string }>();
  const add = (fromId: string, toId: string) => pairs.set(`${fromId}>${toId}`, { fromId, toId });
  for (const s of STAGES)
    for (const m of MACHINES.filter((x) => x.stageId === s.id))
      for (const r of s.recipes) for (const to of bufferUsers.get(r.output)!) add(m.id, to);
  for (const w of WAREHOUSES)
    for (const i of w.items) {
      if (i.sink.kind === 'shipping') add(w.machineId, 'DOCK');
      else for (const to of bufferUsers.get(i.sink.buffer)!) add(w.machineId, to);
    }
  return [...pairs].map(([id, p]) => ({ id, ...p, ...transportPlan(p.fromId, p.toId) }));
}

/** Reference tables of the material flow. They mirror the configuration in the shared package. */
async function seedFlow(tx: Prisma.TransactionClient): Promise<void> {
  await tx.materialType.deleteMany();
  await tx.materialType.createMany({ data: MATERIALS });
  await tx.processStage.deleteMany();
  await tx.processStage.createMany({
    data: STAGES.map((s) => ({
      id: s.id,
      name: s.name,
      departmentIds: [
        ...new Set(MACHINES.filter((m) => m.stageId === s.id).map((m) => m.departmentId)),
      ].join(),
      batchQty: BATCH_QTY[s.id]!,
      unit: bufferById.get(s.recipes[0]!.output)!.unit,
      isInspection: INSPECTION_STAGES.includes(s.id),
    })),
  });
  await tx.billOfMaterials.deleteMany();
  await tx.billOfMaterials.createMany({
    data: BOM.map(({ input, output, ...x }) => ({ ...x, inputType: input, outputType: output })),
  });
  await tx.transportRoute.deleteMany();
  await tx.transportRoute.createMany({ data: transportRoutes() });
}

/** Clears simulated data only. Layouts, routes and structure stay. */
export async function clearSimulation(db: Db): Promise<void> {
  await db.$transaction([
    db.machineState.deleteMany(),
    db.sensorReading.deleteMany(),
    db.productionRecord.deleteMany(),
    db.downtimeEvent.deleteMany(),
    db.alarm.deleteMany(),
    db.maintenanceTask.deleteMany(),
    db.inventoryItem.deleteMany(),
    db.warehouseMovement.deleteMany(),
    db.materialBatch.deleteMany(),
    db.batchLink.deleteMany(),
    db.productionJob.deleteMany(),
    db.materialMovement.deleteMany(),
    db.productionEvent.deleteMany(),
    db.qualityResult.deleteMany(),
    db.materialInventory.deleteMany(),
    db.flowSample.deleteMany(),
    db.simulationRun.deleteMany(),
  ]);
}

const batchRow = (b: BatchRt) => ({
  id: b.id,
  material: b.mat,
  product: b.prod,
  unit: b.unit,
  quantity: b.qty + b.held,
  initialQuantity: b.qty0,
  rejected: b.rejected,
  status: b.status,
  machineId: b.at,
  destination: b.dest,
  buffer: b.buf,
  slot: b.slot,
  stage: b.stage,
  createdMinute: b.created,
  updatedMinute: b.updated,
});

/** Writes everything the engine emitted. Rows keyed by id are replaced, so updates and inserts are the same path. */
export async function persistEvents(db: Db, e: EngineEvents): Promise<void> {
  const alarms = [...e.alarms.values()];
  const downtime = [...e.downtime.values()];
  const tasks = [...e.tasks.values()];
  const cycle = new Map(MACHINES.map((m) => [m.id, 1 / m.idealRate]));
  await db.$transaction(
    async (tx) => {
      for (const c of chunks(e.buckets)) {
        await tx.productionRecord.createMany({
          data: c.map((b) => ({
            machineId: b.machineId,
            simMinute: b.simMinute,
            plannedMin: b.counters.planned,
            operatingMin: b.counters.operating,
            downtimeMin: b.counters.downtime,
            idleMin: b.counters.idle,
            idealCycleMin: cycle.get(b.machineId)!,
            totalCount: b.counters.total,
            goodCount: b.counters.good,
            energyKwh: b.counters.energy,
          })),
        });
        await tx.sensorReading.createMany({
          data: c.map((b) => ({
            machineId: b.machineId,
            simMinute: b.simMinute,
            temperature: b.temperature,
            vibration: b.vibration,
            power: b.power,
          })),
        });
      }
      for (const c of chunks(e.states)) await tx.machineState.createMany({ data: c });
      for (const c of chunks(e.movements)) await tx.warehouseMovement.createMany({ data: c });
      for (const c of chunks(alarms)) {
        await tx.alarm.deleteMany({ where: { id: { in: c.map((x) => x.id) } } });
        await tx.alarm.createMany({ data: c });
      }
      for (const c of chunks(downtime)) {
        await tx.downtimeEvent.deleteMany({ where: { id: { in: c.map((x) => x.id) } } });
        await tx.downtimeEvent.createMany({ data: c });
      }
      for (const c of chunks(tasks)) {
        await tx.maintenanceTask.deleteMany({ where: { id: { in: c.map((x) => x.id) } } });
        await tx.maintenanceTask.createMany({ data: c });
      }
      await persistFlow(tx, e);
    },
    { timeout: 60_000 },
  );
}

/** Replacing rows by id makes it safe to write the same event twice. */
async function persistFlow(tx: Prisma.TransactionClient, e: EngineEvents): Promise<void> {
  const ids = <T>(list: T[], id: (x: T) => string) => ({ in: list.map(id) });
  for (const c of chunks([...e.batches.values()])) {
    await tx.materialBatch.deleteMany({ where: { id: ids(c, (x) => x.id) } });
    await tx.materialBatch.createMany({ data: c.map(batchRow) });
  }
  // Some batches reach a child in several portions.
  const links = new Map<string, EngineEvents['links'][number]>();
  for (const l of e.links) {
    const key = `${l.parentId}>${l.childId}`;
    links.set(key, { ...l, quantity: l.quantity + (links.get(key)?.quantity ?? 0) });
  }
  const list = [...links.values()];
  for (const c of chunks([...new Set(list.map((x) => x.childId))]))
    await tx.batchLink.deleteMany({ where: { childId: { in: c } } });
  for (const c of chunks(list)) await tx.batchLink.createMany({ data: c });
  for (const c of chunks([...e.jobs.values()])) {
    await tx.productionJob.deleteMany({ where: { id: ids(c, (x) => x.id) } });
    await tx.productionJob.createMany({ data: c });
  }
  for (const c of chunks([...e.transports.values()])) {
    await tx.materialMovement.deleteMany({ where: { id: ids(c, (x) => x.id) } });
    await tx.materialMovement.createMany({ data: c });
  }
  for (const c of chunks(e.flow)) {
    await tx.productionEvent.deleteMany({ where: { id: ids(c, (x) => x.id) } });
    await tx.productionEvent.createMany({ data: c.map((x) => ({ ...x, related: x.related.join() })) });
  }
  for (const c of chunks(e.quality)) {
    await tx.qualityResult.deleteMany({ where: { batchId: ids(c, (x) => x.batchId) } });
    await tx.qualityResult.createMany({ data: c });
  }
  for (const c of chunks(e.samples)) {
    await tx.flowSample.deleteMany({ where: { simMinute: { in: c.map((x) => x.t) } } });
    await tx.flowSample.createMany({ data: c.map((x) => ({ simMinute: x.t, data: JSON.stringify(x) })) });
  }
}

export async function saveSnapshot(db: Db, engine: SimulationEngine): Promise<void> {
  const s = engine.state;
  const data = { kind: 'LIVE', seed: s.seed, simMinute: s.t, snapshot: JSON.stringify(s) };
  await db.simulationRun.upsert({ where: { id: LIVE_RUN }, create: { id: LIVE_RUN, ...data }, update: data });
  for (const w of WAREHOUSES) {
    for (const item of warehouseById.get(w.id)!.items) {
      const stored = s.warehouses[w.id]!.slots.filter((x) => x?.item === item.id);
      const row = {
        warehouseId: w.id,
        name: item.name,
        unit: item.unit,
        pallets: stored.length,
        maxPallets: item.maxPallets,
        quantity: stored.reduce((q, x) => q + (x?.qty ?? 0), 0),
        simMinute: s.t,
      };
      await db.inventoryItem.upsert({ where: { id: item.id }, create: { id: item.id, ...row }, update: row });
    }
  }
  const stock = BUFFERS.map((b) => ({
    id: b.id,
    name: b.name,
    material: bufferMaterial.get(b.id)!,
    unit: b.unit,
    quantity: s.buffers[b.id]!,
    inTransit: engine.flow.inTransit(b.id),
    capacity: b.capacity,
    batches: s.flow.lots[b.id]!.length,
    simMinute: s.t,
  }));
  await db.$transaction([
    db.materialInventory.deleteMany(),
    db.materialInventory.createMany({ data: stock }),
  ]);
}

export async function loadSnapshot(db: Db): Promise<string | null> {
  const run = await db.simulationRun.findUnique({ where: { id: LIVE_RUN } });
  return run?.snapshot ?? null;
}

/**
 * Makes the database agree with a restored engine after an unclean stop. Rows newer than the snapshot come from
 * a future the engine is about to simulate again; open alarms and tasks the engine does not know are stale.
 */
export async function reconcile(db: Db, engine: SimulationEngine): Promise<void> {
  const { t, alarms, tasks } = engine.state;
  const gt = { gt: t };
  await db.$transaction([
    db.productionRecord.deleteMany({ where: { simMinute: gt } }),
    db.sensorReading.deleteMany({ where: { simMinute: gt } }),
    db.machineState.deleteMany({ where: { simMinute: gt } }),
    db.warehouseMovement.deleteMany({ where: { simMinute: gt } }),
    db.alarm.deleteMany({ where: { simMinute: gt } }),
    db.downtimeEvent.deleteMany({ where: { startMinute: gt } }),
    db.materialBatch.deleteMany({ where: { createdMinute: gt } }),
    db.batchLink.deleteMany({ where: { simMinute: gt } }),
    db.productionJob.deleteMany({ where: { startMinute: gt } }),
    db.materialMovement.deleteMany({ where: { startMinute: gt } }),
    db.productionEvent.deleteMany({ where: { simMinute: gt } }),
    db.qualityResult.deleteMany({ where: { simMinute: gt } }),
    db.flowSample.deleteMany({ where: { simMinute: gt } }),
    db.alarm.updateMany({
      where: { status: { not: 'RESOLVED' }, id: { notIn: Object.values(alarms).map((a) => a.id) } },
      data: { status: 'RESOLVED', resolvedAt: t },
    }),
    db.maintenanceTask.deleteMany({
      where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] }, id: { notIn: Object.keys(tasks) } },
    }),
  ]);
  // Batches that changed after the snapshot go back to what the engine knows.
  engine.flow.saveAll();
}

export async function pruneHistory(db: Db, t: number): Promise<void> {
  const lt = { lt: t - RETAIN_MIN - BUCKET_MIN };
  await db.$transaction([
    db.productionRecord.deleteMany({ where: { simMinute: lt } }),
    db.sensorReading.deleteMany({ where: { simMinute: lt } }),
    db.machineState.deleteMany({ where: { simMinute: lt } }),
    db.warehouseMovement.deleteMany({ where: { simMinute: lt } }),
    db.downtimeEvent.deleteMany({ where: { endMinute: lt } }),
    db.alarm.deleteMany({ where: { resolvedAt: lt } }),
    db.flowSample.deleteMany({ where: { simMinute: lt } }),
    db.batchLink.deleteMany({ where: { simMinute: lt } }),
    db.materialBatch.deleteMany({
      where: { status: { in: ['COMPLETED', 'REJECTED'] }, updatedMinute: lt },
    }),
    db.qualityResult.deleteMany({ where: { simMinute: lt } }),
    db.productionJob.deleteMany({ where: { startMinute: { lt: t - FLOW_RETAIN_MIN } } }),
    db.materialMovement.deleteMany({ where: { startMinute: { lt: t - FLOW_RETAIN_MIN } } }),
    db.productionEvent.deleteMany({ where: { simMinute: { lt: t - FLOW_RETAIN_MIN } } }),
  ]);
}
