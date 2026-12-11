/** Read models of the material flow: what the web app sees, and what gets sampled for the charts. */
import {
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
} from '@twin/shared';
import { balance } from './balance';
import type { SimulationEngine } from './engine';
import { SUBSTEPS } from './fleet';
import { departmentAt, TRUCK_MIN, TRUCK_PALLETS } from './flow';
import { type BatchRt, BUCKET_MIN, type Io, TICK_MIN } from './state';

const nameOf = (id: string | null) =>
  id === 'DOCK' ? 'Shipping dock' : id ? (machineById.get(id)?.name ?? id) : 'Unknown';
export const isDown = (status: string) =>
  status === 'FAULT' || status === 'MAINTENANCE' || status === 'OFFLINE';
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
