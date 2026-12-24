/** Read models of the material flow: what the web app sees, and what gets sampled for the charts. */
import {
  isHalted,
  BATCH_QTY,
  type BatchDto,
  type BottleneckCause,
  type BottleneckLive,
  bufferById,
  BUFFERS,
  bufferUsers,
  DEPARTMENTS,
  type DependencyLive,
  dependents,
  type FlowLive,
  type FlowSample,
  type FlowStats,
  flowStateOf,
  machineById,
  MACHINES,
  materialById,
  MIN_BATCH,
  type QueueLive,
  safeDiv,
  type StageDef,
  STAGES,
  type TransportLive,
  WAREHOUSES,
} from '../index';
import { balance } from './balance';
import type { SimulationEngine } from './engine';
import { SUBSTEPS } from './fleet-parts';
import { departmentAt, TRUCK_MIN, TRUCK_PALLETS } from './flow';
import { type BatchRt, BUCKET_MIN, type Io } from './state';

const nameOf = (id: string | null) =>
  id === 'DOCK'
    ? 'Shipping dock'
    : id === 'RECV'
      ? 'Receiving dock'
      : id
        ? (machineById.get(id)?.name ?? id)
        : 'Unknown';
/** Not making anything: stopped by a fault, for maintenance, taken offline or paused by an operator. */
export const isDown = (status: string) => isHalted(status);
const sumBy = <T>(list: readonly T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

type BatchFields = Omit<BatchRt, 'born'>;

export function locationOf(b: Pick<BatchFields, 'status' | 'at' | 'dest' | 'slot'>): string {
  const at = nameOf(b.at);
  switch (b.status) {
    case 'IN_STORAGE':
      return `${at}, location ${(b.slot ?? 0) + 1}`;
    case 'IN_TRANSIT':
      return b.dest ? `${at} to ${nameOf(b.dest)}` : `On ${at}`;
    case 'WAITING':
      return b.dest === 'DOCK' ? 'Shipping dock' : `Waiting at ${at}`;
    case 'PROCESSING':
    case 'BLOCKED':
      return b.dest ? `Held before ${nameOf(b.dest)}` : at;
    case 'REJECTED':
      return `Rejected at ${at}`;
    case 'COMPLETED':
      return `Last seen at ${at}`;
  }
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function batchDto(b: BatchFields): BatchDto {
  return {
    id: b.id,
    material: b.mat,
    product: b.prod,
    quantity: round3(b.qty + b.held),
    initialQuantity: b.qty0,
    unit: b.unit,
    status: b.status,
    machineId: b.at,
    departmentId: departmentAt(b.at),
    location: locationOf(b),
    stage: b.stage,
    destination: b.dest,
    buffer: b.buf,
    slot: b.slot,
    createdAt: b.created,
    updatedAt: b.updated,
    rejected: b.rejected,
  };
}

/** Minutes covered by the rolling in/out counters of the buffers. */
const ioMinutes = (e: SimulationEngine, win: Io[]) => win.length * BUCKET_MIN + (e.state.t % BUCKET_MIN);

export function rates(
  e: SimulationEngine,
  buffer: string,
): { inRate: number; outRate: number; minutes: number } {
  const io = e.flow.f.io[buffer]!;
  const minutes = ioMinutes(e, io.win);
  const all = [...io.win, io.cur];
  return {
    inRate: safeDiv(
      sumBy(all, (x) => x[0]),
      minutes,
    ),
    outRate: safeDiv(
      sumBy(all, (x) => x[1]),
      minutes,
    ),
    minutes,
  };
}

const storedItem = new Map(
  WAREHOUSES.flatMap((w) =>
    w.items.flatMap((item) =>
      item.sink.kind === 'buffer' ? [[item.sink.buffer, { w, item }] as const] : [],
    ),
  ),
);
const affectedBy = new Map(BUFFERS.map((b) => [b.id, dependents(b.id)]));

/**
 * Largest lot that enters or leaves a buffer at once. Over a short window the rates are only accurate to within
 * one lot, so a smaller difference between them says nothing.
 */
const lotOf = new Map(
  BUFFERS.map((b) => {
    const lots = STAGES.flatMap((s) =>
      s.recipes.flatMap((r) => [
        ...(r.output === b.id ? [BATCH_QTY[s.id]!] : []),
        ...r.inputs.filter((i) => i.buffer === b.id).map((i) => BATCH_QTY[s.id]! * i.perUnit),
      ]),
    );
    const pallets = WAREHOUSES.flatMap((w) =>
      w.items.flatMap((i) =>
        (i.sink.kind === 'buffer' && i.sink.buffer === b.id) ||
        (i.source.kind === 'buffer' && i.source.buffer === b.id)
          ? [i.palletQty]
          : [],
      ),
    );
    return [b.id, Math.max(0, ...lots, ...pallets)] as const;
  }),
);

/** Machines that stand still for want of this buffer. */
function waitingFor(e: SimulationEngine, buffer: string): string[] {
  return bufferUsers.get(buffer)!.filter((id) => {
    const m = e.machine(id);
    if (m.status !== 'IDLE' || m.idleKind !== 'starved') return false;
    const stage = STAGES.find((s) => s.id === machineById.get(id)!.stageId);
    return stage?.recipes.some((r) =>
      r.inputs.some(
        (i) => i.buffer === buffer && e.flow.level(buffer) / i.perUnit < BATCH_QTY[stage.id]! * MIN_BATCH,
      ),
    );
  });
}

export function dependencies(e: SimulationEngine): DependencyLive[] {
  return BUFFERS.map((b) => {
    const { inRate, outRate, minutes } = rates(e, b.id);
    const level = e.flow.level(b.id);
    const inTransit = e.flow.inTransit(b.id);
    // What will still arrive: from the stage before, or out of storage.
    let stock = level + inTransit;
    let supply: number | null = inRate;
    const fromStore = storedItem.get(b.id);
    if (fromStore) {
      const { w, item } = fromStore;
      const rt = e.state.warehouses[w.id]!;
      stock += sumBy(rt.slots, (x) => (x?.item === item.id ? x.qty : 0));
      if (item.source.kind === 'supplier') {
        const cut = e.state.mods.some((m) => m.kind === 'noSupply' && m.itemId === item.id);
        supply = cut ? 0 : null; // Orders are placed as needed.
      } else {
        const feed = item.source.buffer;
        stock += e.flow.level(feed) + e.flow.inTransit(feed);
        supply = rates(e, feed).inRate;
      }
      if (isDown(e.machine(w.machineId).status)) {
        stock = level + inTransit;
        supply = 0;
      }
    }
    const waiting = waitingFor(e, b.id);
    const net = supply === null ? 0 : outRate - supply;
    const known =
      minutes >= 10 && outRate > 0 && net > outRate * 0.2 && net * minutes > lotOf.get(b.id)! * 1.5;
    return {
      buffer: b.id,
      name: b.name,
      unit: b.unit,
      level,
      capacity: b.capacity,
      inTransit,
      inRate,
      outRate,
      shortageMin: waiting.length > 0 ? 0 : known ? stock / net : null,
      waiting,
      affected: affectedBy.get(b.id)!,
    };
  });
}

export const SHORTAGE_SOON_MIN = 15;
export const isShortage = (d: DependencyLive) => d.shortageMin !== null && d.shortageMin <= SHORTAGE_SOON_MIN;

function queueOf(
  e: SimulationEngine,
  stage: StageDef,
): { length: number; capacity: number; coverMin: number } {
  const nominal = BATCH_QTY[stage.id]!;
  // The scarcest input of each recipe decides how much work is really waiting.
  const units = sumBy(stage.recipes, (r) => e.flow.inputLimit(r));
  const most = sumBy(stage.recipes, (r) =>
    Math.min(...r.inputs.map((i) => bufferById.get(i.buffer)!.capacity / i.perUnit)),
  );
  const speed = sumBy(
    MACHINES.filter((m) => m.stageId === stage.id),
    (m) => (isDown(e.machine(m.id).status) ? 0 : m.idealRate),
  );
  return {
    length: Math.floor(units / nominal + 1e-6),
    capacity: Math.floor(most / nominal + 1e-6),
    coverMin: safeDiv(units, speed),
  };
}

const outputs = (stage: StageDef) => [...new Set(stage.recipes.flatMap((r) => affectedBy.get(r.output)!))];

/** Stages that hold up production, worst first. Every entry follows from the present state. */
export function bottlenecks(e: SimulationEngine): BottleneckLive[] {
  const out: BottleneckLive[] = [];
  const pace = e.flow.transportPace();
  for (const stage of STAGES) {
    const ms = MACHINES.filter((m) => m.stageId === stage.id);
    const rt = ms.map((m) => ({ def: m, m: e.machine(m.id), c: e.window(m.id) }));
    const q = queueOf(e, stage);
    const fill = safeDiv(q.length, q.capacity);
    const utilization = safeDiv(
      sumBy(rt, (x) => x.c.total),
      sumBy(rt, (x) => x.def.idealRate * x.c.planned),
    );
    const throughput = sumBy(rt, (x) => x.m.rate);
    const down = rt.filter((x) => isDown(x.m.status));
    const idle = (kind: 'starved' | 'blocked') =>
      rt.filter((x) => x.m.status === 'IDLE' && x.m.idleKind === kind && e.state.t - x.m.statusSince >= 3);
    const starved = idle('starved');
    const blocked = idle('blocked');
    const inputs = stage.recipes.flatMap((r) => r.inputs.map((i) => i.buffer));
    const late = e.flow.f.transports.filter(
      (t) => inputs.includes(e.flow.get(t.batch).buf ?? '') && (t.held || t.note !== null || pace < 1),
    );

    const found: { cause: BottleneckCause; score: number; evidence: string; at: typeof rt }[] = [];
    if (down.length > 0)
      found.push({
        cause: 'FAILURE',
        score: 0.35 + 0.45 * (down.length / ms.length) + 0.2 * fill,
        evidence: `${down.length} of ${ms.length} machines stopped`,
        at: down,
      });
    if (starved.length > 0)
      found.push({
        cause: 'SHORTAGE',
        score: 0.3 + 0.35 * (starved.length / ms.length),
        evidence: starved[0]!.m.reason ?? 'Waiting for material',
        at: starved,
      });
    if (blocked.length > 0)
      found.push({
        cause: 'FULL_BUFFER',
        score: 0.3 + 0.3 * (blocked.length / ms.length),
        evidence: blocked[0]!.m.reason ?? 'Output is full',
        at: blocked,
      });
    if (late.length > 0)
      found.push({
        cause: 'TRANSPORT',
        score: 0.4 + 0.4 * (1 - pace),
        evidence: `${late.length} deliveries delayed`,
        at: rt,
      });
    if (fill >= 0.75 && utilization >= 0.7)
      found.push({
        cause: 'QUEUE',
        score: 0.35 + 0.4 * Math.min(1, (fill - 0.75) / 0.25),
        evidence: `${q.length} of ${q.capacity} batches queued at ${Math.round(utilization * 100)}% utilization`,
        at: rt,
      });
    const worst = found.sort((a, b) => b.score - a.score)[0];
    if (!worst) continue;
    const first = worst.at.reduce((a, b) => (a.m.statusSince <= b.m.statusSince ? a : b));
    const machine = first.def;
    const standing = worst.cause !== 'QUEUE' && worst.cause !== 'TRANSPORT';
    out.push({
      stageId: stage.id,
      stage: stage.name,
      machineId: machine.id,
      machineIds: worst.at.map((x) => x.def.id),
      departmentId: machine.departmentId,
      cause: worst.cause,
      score: Math.min(1, worst.score),
      queue: q.length,
      queueCapacity: q.capacity,
      utilization,
      throughput,
      capacity: sumBy(ms, (m) => m.idealRate),
      unit: ms[0]!.unit,
      waitMin: standing ? e.state.t - first.m.statusSince : q.coverMin,
      downstream: outputs(stage),
      evidence: worst.evidence,
    });
  }
  for (const w of WAREHOUSES) {
    const m = e.machine(w.machineId);
    const queue = e.state.warehouses[w.id]!.queue;
    const down = isDown(m.status);
    if (!down && queue < 4) continue;
    const c = e.window(w.machineId);
    out.push({
      stageId: w.id,
      stage: w.name,
      machineId: w.machineId,
      machineIds: [w.machineId],
      departmentId: w.id,
      cause: down ? 'FAILURE' : 'QUEUE',
      score: down ? 0.7 : 0.45,
      queue,
      queueCapacity: w.items.length * 2,
      utilization: Math.min(1, safeDiv(c.total * w.cycleMin, c.planned)),
      throughput: m.rate,
      capacity: 1 / w.cycleMin,
      unit: 'mov',
      waitMin: queue * w.cycleMin,
      downstream: [
        ...new Set(w.items.flatMap((i) => (i.sink.kind === 'buffer' ? affectedBy.get(i.sink.buffer)! : []))),
      ],
      evidence: down ? (m.reason ?? 'Crane stopped') : `${queue} pallet movements waiting`,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 10);
}

export function flowStats(e: SimulationEngine, deps: readonly DependencyLive[]): FlowStats {
  const { f } = e.flow;
  const all = Object.values(f.batches);
  const count = (status: string) => all.filter((b) => b.status === status).length;
  const kind = (b: BatchRt) => materialById.get(b.mat)!.kind;
  const shipping = (b: BatchRt) => b.mat === 'PACKAGED_ZIPPER' && b.at === 'ASRS-03';
  const packed = e.state.trend.slice(-15);
  const checks = [...f.inspected.win, f.inspected.cur];
  return {
    rawKg: sumBy(all, (b) => (kind(b) === 'raw' ? b.qty + b.held : 0)),
    wipBatches: all.filter((b) => kind(b) !== 'raw' && b.status !== 'REJECTED' && !shipping(b)).length,
    finishedPcs: sumBy(all, (b) => (shipping(b) ? b.qty : 0)),
    activeTransfers: f.transports.length,
    processing: Object.keys(f.jobs).filter((id) => !isDown(e.machine(id).status)).length,
    waiting: count('WAITING'),
    stored: count('IN_STORAGE'),
    blockedMachines: MACHINES.filter((m) => {
      const rt = e.machine(m.id);
      return isDown(rt.status) || rt.status === 'IDLE';
    }).length,
    shortages: deps.filter(isShortage).length,
    throughput: safeDiv(
      sumBy(packed, (p) => p.packed),
      packed.length,
    ),
    leadTimeMin:
      f.lead.length > 0
        ? safeDiv(
            sumBy(f.lead, (x) => x),
            f.lead.length,
          )
        : null,
    rejectRate: safeDiv(
      sumBy(checks, (x) => x[1]),
      sumBy(checks, (x) => x[0]),
    ),
  };
}

export function queueLive(e: SimulationEngine, machineId: string): QueueLive {
  const m = e.machine(machineId);
  const job = e.flow.job(machineId);
  const stage = STAGES.find((s) => s.id === machineById.get(machineId)!.stageId);
  const out = job ? e.flow.get(job.out) : null;
  return {
    state: flowStateOf(m.status, m.idleKind, job !== undefined || (!stage && m.load > 0)),
    job:
      job && out
        ? {
            id: job.id,
            batchId: job.out,
            material: out.mat,
            product: out.prod,
            quantity: job.qty,
            progress: Math.min(1, safeDiv(job.done, job.qty)),
            rejected: job.rejected,
            startedAt: job.started,
            inputs: job.inputs.map((i) => ({
              batchId: i.batch,
              material: i.mat,
              quantity: i.qty,
              unit: i.unit,
            })),
          }
        : null,
    waiting: Object.values(e.flow.f.batches)
      .filter((b) => b.status === 'WAITING' && b.at === machineId && b.dest === null)
      .map((b) => b.id),
    ...(stage
      ? queueOf(e, stage)
      : {
          length: e.state.warehouses[machineById.get(machineId)!.departmentId]!.queue,
          capacity: 0,
          coverMin: 0,
        }),
  };
}

export function transportsLive(e: SimulationEngine): TransportLive[] {
  const pace = e.flow.transportPace();
  return e.flow.f.transports.map((t) => {
    const b = e.flow.get(t.batch);
    return {
      id: t.id,
      batchId: b.id,
      material: b.mat,
      product: b.prod,
      quantity: b.qty,
      from: t.from,
      to: t.to,
      mode: t.mode,
      progress: 1 - t.left / t.total,
      totalMin: t.total,
      pace: t.held || t.note ? 0 : pace,
      held: t.held,
      containers: sumBy(t.trips, (x) => x.n),
      waiting: e.flow.fleet.custody(t).source,
      delivered: e.flow.fleet.custody(t).destination,
      vehicles: t.trips.flatMap((x) => (x.vehicle && x.state !== 'DONE' ? [x.vehicle] : [])),
      note: t.note,
    };
  });
}

const NO_STATS: FlowStats = {
  rawKg: 0,
  wipBatches: 0,
  finishedPcs: 0,
  activeTransfers: 0,
  processing: 0,
  waiting: 0,
  stored: 0,
  blockedMachines: 0,
  shortages: 0,
  throughput: 0,
  leadTimeMin: null,
  rejectRate: 0,
};

export function flowLive(e: SimulationEngine): FlowLive {
  const { f } = e.flow;
  // The visual simulation is not for managing: what only its analyses need is neither worked out nor sent.
  const show = e.state.show !== undefined;
  const deps = show ? [] : dependencies(e);
  return {
    batches: Object.values(f.batches)
      .filter((b) => b.status !== 'IN_STORAGE')
      .map(batchDto),
    transports: transportsLive(e),
    vehicles: e.flow.fleet.live(),
    samples: e.flow.fleet.sampleCount,
    sampleMin: e.tickMin / SUBSTEPS,
    window: e.flow.fleet.window,
    lifts: f.lifts.map((l) => ({
      buildingId: l.buildingId,
      y: round3(l.y),
      vehicleId: l.vehicle,
      phase: l.phase,
      queue: e.flow.fleet.liftQueue(l.buildingId),
      use: round3(l.use),
    })),
    doors: e.flow.fleet.doorsLive(),
    logistics: e.flow.fleet.logistics(),
    machines: Object.fromEntries(MACHINES.map((m) => [m.id, queueLive(e, m.id)])),
    dependencies: deps,
    bottlenecks: show ? [] : bottlenecks(e),
    balance: show ? [] : balance(e, deps),
    stats: show ? NO_STATS : flowStats(e, deps),
    ...(show ? { trucks: e.flow.yard.live(), people: e.flow.crew!.live() } : {}),
    truck: {
      loaded: f.truck.loaded.length,
      capacity: TRUCK_PALLETS,
      progress: f.truck.left === null ? null : 1 - f.truck.left / TRUCK_MIN,
      totalMin: TRUCK_MIN,
    },
    deliveries: WAREHOUSES.flatMap((w) =>
      e.state.warehouses[w.id]!.arrivals.map((a) => ({
        itemId: a.itemId,
        pallets: a.pallets,
        inMin: Math.max(0, a.at - e.state.t),
      })),
    ),
    events: show ? [] : f.recent.slice(0, 12),
  };
}

/** One point for the charts. Starts a new period for the job durations. */
export function takeSample(e: SimulationEngine): FlowSample {
  const { f } = e.flow;
  const deps = dependencies(e);
  const s = flowStats(e, deps);
  const trend = e.state.trend.slice(-BUCKET_MIN);
  const all = Object.values(f.batches);
  const worst = bottlenecks(e)[0];
  const jobMin = Object.fromEntries(
    Object.entries(f.jobMin).map(([d, [min, n]]) => [d, round(safeDiv(min, n))]),
  );
  f.jobMin = {};
  return {
    t: e.state.t,
    rawKg: round(s.rawKg),
    wipBatches: s.wipBatches,
    finishedPcs: s.finishedPcs,
    activeTransfers: s.activeTransfers,
    waiting: s.waiting,
    processing: s.processing,
    blockedMachines: s.blockedMachines,
    shortages: s.shortages,
    throughput: round(
      safeDiv(
        sumBy(trend, (p) => p.packed),
        trend.length,
      ),
    ),
    leadTimeMin: s.leadTimeMin === null ? null : round(s.leadTimeMin),
    flow: Object.fromEntries(
      DEPARTMENTS.filter((d) => d.outputStage).map((d) => [
        d.id,
        round(
          safeDiv(
            sumBy(trend, (p) => p.dept[d.id] ?? 0),
            trend.length,
          ),
        ),
      ]),
    ),
    stock: Object.fromEntries(
      DEPARTMENTS.map((d) => [
        d.id,
        all.filter((b) => b.status !== 'IN_TRANSIT' && departmentAt(b.at) === d.id).length,
      ]),
    ),
    jobMin,
    bottleneck: worst
      ? {
          stageId: worst.stageId,
          stage: worst.stage,
          departmentId: worst.departmentId,
          cause: worst.cause,
          score: round(worst.score),
        }
      : null,
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
