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
  type DockId,
  dockSpot,
  type FlowLive,
  handlingAt,
  INSPECTION_STAGES,
  isDock,
  machineById,
  materialById,
  type MaterialType,
  palletPath,
  type PlacementMap,
  type Point3,
  type ProductId,
  stackSpot,
  standCount,
  standSpot,
  type TransportLive,
  type TruckLive,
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

/** Shared materials belong to every product. */
export function matches(
  b: Pick<BatchDto, 'id' | 'material' | 'product' | 'status' | 'departmentId'>,
  f: FlowFilter,
): boolean {
  return (
    (!f.product || b.product === null || b.product === f.product) &&
    (!f.material || b.material === f.material) &&
    (!f.status || b.status === f.status) &&
    (!f.departmentId || b.departmentId === f.departmentId) &&
    (!f.search || b.id.includes(f.search.trim().toUpperCase()))
  );
}

// ------------------------------------------------------------------ stands

/** Containers on one stand: along, across, and on top of each other. */
export const STACK = [2, 2, 4] as const;
export const STAND_CAPACITY = STACK[0] * STACK[1] * STACK[2];

/** Place `i` on a stand, in the scene. */
export function onStand(machineId: string, k: number, i: number, places: PlacementMap): Point3 {
  const m = machineById.get(machineId)!;
  const [bx, bz] = buildingById.get(m.buildingId)!.position;
  const [x, z] = standSpot(machineId, k, places);
  const [dx, dy, dz] = stackSpot(i, STACK);
  return [bx + x + dx, floorY(m.buildingId, m.floorId) + DECK_Y + dy, bz + z + dz];
}
/** Place `i` of pallet `n` on a dock. */
export function onDock(n: number, i: number, dock: DockId = 'DOCK'): Point3 {
  const [x, z] = dockSpot(n, dock);
  const [dx, dy, dz] = stackSpot(i, STACK);
  return [x + dx, DOCK_BED + dy, z + dz];
}

/** Height of the roller beds that pallets stand on at the docks. */
export const DOCK_BED = 0.14;

const inputs = new Map<string, MaterialType[]>();
/** Materials a machine works on. Each has a stand of its own. */
function inputsOf(machineId: string): MaterialType[] {
  let list = inputs.get(machineId);
  if (!list) {
    list = [
      ...new Set(
        [...bufferUsers].flatMap(([b, users]) => (users.includes(machineId) ? [bufferMaterial.get(b)!] : [])),
      ),
    ];
    inputs.set(machineId, list);
  }
  return list;
}
/** Stands for a material at a machine: its own, then those nothing else needs. */
export function inputStands(machineId: string, material: MaterialType): number[] {
  const list = inputsOf(machineId);
  const n = standCount(machineId) - 1;
  const own = 1 + (Math.max(0, list.indexOf(material)) % n);
  const inspects = INSPECTION_STAGES.includes(machineById.get(machineId)!.stageId);
  const spare: number[] = [];
  for (let k = list.length + 1; k <= n - (inspects ? 1 : 0); k++) if (k !== own) spare.push(k);
  return [own, ...spare];
}
/**
 * Stands for goods that wait for a vehicle. A store hands out whole pallets, up to 12 containers each, and needs a
 * second stand: the one between its inputs and its output, on floor that vehicles keep off already.
 */
export function outputStands(machineId: string): number[] {
  return machineById.get(machineId)!.type === 'asrs' ? [0, standCount(machineId)] : [0];
}
/** Every stand that is drawn at a machine. */
export const standsOf = (machineId: string): number[] => [
  ...Array.from({ length: standCount(machineId) }, (_, k) => k),
  ...outputStands(machineId).slice(1),
];
/** The stand for rejects is the last one. */
const rejectStand = (machineId: string) => standCount(machineId) - 1;

/** Hands out places on stands. Nothing is drawn that does not fit. */
export class Stands {
  private used = new Map<string, number>();

  constructor(private readonly places: PlacementMap) {}

  private count(machineId: string, k: number): number {
    return this.used.get(`${machineId}:${k}`) ?? 0;
  }
  /** How far the stands for something are filled: the next free stand and place. */
  private next(machineId: string, stands: number[]): { k: number; i: number } | null {
    for (const k of stands)
      if (this.count(machineId, k) < STAND_CAPACITY) return { k, i: this.count(machineId, k) };
    return null;
  }
  take(machineId: string, stands: number[], n: number): Point3[] {
    const out: Point3[] = [];
    for (let j = 0; j < n; j++) {
      const at = this.next(machineId, stands);
      if (!at) break;
      this.used.set(`${machineId}:${at.k}`, at.i + 1);
      out.push(onStand(machineId, at.k, at.i, this.places));
    }
    return out;
  }
  /** Where container `j` of those being moved to or from a stand is put down or picked up. */
  spot(machineId: string, stands: number[], j: number): Point3 {
    const at = this.next(machineId, stands) ?? { k: stands[0]!, i: STAND_CAPACITY - 1 };
    return onStand(machineId, at.k, Math.min(STAND_CAPACITY - 1, at.i + j), this.places);
  }
  dock = 0;
  /** Place kept for a batch at a dock, where the simulation gives it one. */
  readonly kept = new Map<string, number>();
}

/** Where a vehicle's containers come from or go to. */
export function handlingSpot(
  stands: Stands,
  side: 'LOAD' | 'UNLOAD',
  machineId: string,
  material: MaterialType,
  j: number,
  batchId = '',
): Point3 {
  if (isDock(machineId)) return onDock(stands.kept.get(batchId) ?? stands.dock, j, machineId);
  return stands.spot(
    machineId,
    side === 'LOAD' ? outputStands(machineId) : inputStands(machineId, material),
    j,
  );
}

/** Everything that stands still: queues, work in progress, loads waiting for a vehicle, rejects, and the dock. */
export function standing(
  flow: FlowLive,
  places: PlacementMap,
  keep: (b: BatchDto) => boolean,
  /** Containers that are drawn with their vehicle, by transport. */
  handled: ReadonlyMap<string, number> = new Map(),
  /** Batches that are drawn with a road truck. */
  trucked: ReadonlySet<string> = new Set(),
): { goods: Standing[]; stands: Stands } {
  const goods: Standing[] = [];
  const stands = new Stands(places);
  const byId = new Map(flow.batches.map((b) => [b.id, b]));
  const reserved = new Map<string, number>();
  for (const q of Object.values(flow.machines))
    for (const i of q.job?.inputs ?? []) reserved.set(i.batchId, (reserved.get(i.batchId) ?? 0) + i.quantity);

  const add = (
    b: BatchDto,
    kind: GoodsKind,
    floorId: string | null,
    spots: Point3[],
    status: BatchStatus = b.status,
  ) => {
    if (spots.length > 0 && keep(b))
      goods.push({
        batchId: b.id,
        kind,
        product: b.product,
        floorId,
        color: categoryColor(b.material, status),
        spots,
      });
  };

  for (const [id, q] of Object.entries(flow.machines)) {
    const { floorId } = machineById.get(id)!;
    // Input is used up container by container, and output appears container by container.
    for (const input of q.job?.inputs ?? []) {
      const b = byId.get(input.batchId);
      if (!b) continue;
      const left = Math.ceil(containersFor(b.material, input.quantity) * (1 - q.job!.progress) - 1e-9);
      add(b, b.material, floorId, stands.take(id, inputStands(id, b.material), left), 'PROCESSING');
    }
    for (const batchId of q.waiting) {
      const b = byId.get(batchId);
      if (!b) continue;
      const n = containersFor(b.material, b.quantity - (reserved.get(b.id) ?? 0));
      add(b, b.material, floorId, stands.take(id, inputStands(id, b.material), n));
    }
    const made = q.job ? byId.get(q.job.batchId) : undefined;
    if (made) {
      const n = Math.floor(containersFor(made.material, q.job!.quantity) * q.job!.progress + 1e-9);
      add(made, made.material, floorId, stands.take(id, [0], n), 'PROCESSING');
    }
  }

  for (const t of flow.transports) {
    const b = byId.get(t.batchId);
    if (!b) continue;
    const left = Math.max(0, t.waiting - (handled.get(t.id) ?? 0));
    if ((isDock(t.from) || isDock(t.to)) && b.slot !== null) stands.kept.set(b.id, b.slot);
    if (isDock(t.from)) {
      const { from } = t;
      add(
        b,
        b.material,
        null,
        Array.from({ length: left }, (_, i) => onDock(b.slot ?? 0, i, from)),
      );
    } else
      add(b, b.material, machineById.get(t.from)!.floorId, stands.take(t.from, outputStands(t.from), left));
    const to = machineById.get(t.to);
    if (to) add(b, b.material, to.floorId, stands.take(to.id, inputStands(to.id, b.material), t.delivered));
    else if (t.delivered > 0) {
      const n = b.slot ?? stands.dock++;
      add(
        b,
        b.material,
        null,
        Array.from({ length: t.delivered }, (_, i) => onDock(n, i)),
      );
    }
  }

  for (const b of flow.batches) {
    if (!b.machineId) continue;
    const n = containersFor(b.material, b.quantity);
    if (b.status === 'REJECTED' && machineById.has(b.machineId)) {
      const spots = stands.take(b.machineId, [rejectStand(b.machineId)], Math.min(n, 2));
      add(b, 'REJECT', machineById.get(b.machineId)!.floorId, spots);
    } else if (b.status === 'WAITING' && b.destination === 'DOCK') {
      if (trucked.has(b.id)) continue;
      const pallet = b.slot ?? stands.dock++;
      add(
        b,
        b.material,
        null,
        Array.from({ length: Math.min(n, STAND_CAPACITY) }, (_, i) => onDock(pallet, i)),
      );
    }
  }
  return { goods, stands };
}

const NO_TRUCKS: ReadonlySet<string> = new Set();
/** Pallets that belong to a truck at the shipping dock from now on, in the message that is being played. */
export const truckedIn = (flow: FlowLive | null): ReadonlySet<string> =>
  flow?.trucks?.length
    ? new Set(flow.trucks.flatMap((k) => (k.dock === 'DOCK' ? k.pallets.map((p) => p.batchId) : [])))
    : NO_TRUCKS;

type TruckPallet = TruckLive['pallets'][number];
/**
 * Pallets that are in a truck with its back open, or on their way between it and the dock, and where the middle of
 * each underside is. `shown` is what stands still at that moment, `trucks` is where the trucks have got to.
 */
export function truckPallets(
  shown: FlowLive,
  trucks: readonly TruckLive[],
): { pallet: TruckPallet; at: { x: number; y: number; z: number } }[] {
  const out: ReturnType<typeof truckPallets> = [];
  for (const k of trucks) {
    if (k.phase === 'ARRIVING' || k.phase === 'LEAVING') continue;
    const now = k.phase === 'HANDLING' ? handlingAt(k.dock, k.progress) : null;
    k.pallets.forEach((pallet, i) => {
      // Once it has been taken off, it stands on the dock like any other goods.
      if (k.dock === 'RECV' && shown.transports.some((t) => t.batchId === pallet.batchId)) return;
      // Loading fills a truck from the first pallet on, and unloading empties it from the last one back.
      const aboard = now === null || i < now.k;
      const { x, y, z } = palletPath(k.dock, k.bay, i, i === now?.k ? now.t : aboard ? 1 : 0);
      out.push({ pallet, at: { x, y: DOCK_BED + y, z } });
    });
  }
  return out;
}

const paths = new Map<string, { path: Point3[]; length: number[] }>();
let pathsFor: PlacementMap | null = null;

/** Path of a transport, with the distance travelled at each corner. */
export function pathOf(
  t: Pick<TransportLive, 'from' | 'to'>,
  places: PlacementMap,
): { path: Point3[]; length: number[] } {
  if (places !== pathsFor) {
    paths.clear();
    pathsFor = places;
  }
  const key = `${t.from}>${t.to}`;
  let hit = paths.get(key);
  if (!hit) {
    const { path } = transportPath(t.from, t.to, places);
    const length = [0];
    path.forEach((p, i) => {
      if (i > 0) length.push(length[i - 1]! + Math.hypot(...p.map((v, k) => v - path[i - 1]![k]!)));
    });
    hit = { path, length };
    paths.set(key, hit);
  }
  return hit;
}

/** Whether a point lies on an open floor, between its surface and its ceiling. */
export function onFloor(p: { x: number; y: number; z: number }, floorId: string): boolean {
  const b = BUILDINGS.find((x) => x.floors.some((f) => f.id === floorId))!;
  const y = floorY(b.id, floorId);
  return (
    Math.abs(p.x - b.position[0]) <= b.width / 2 &&
    Math.abs(p.z - b.position[1]) <= b.depth / 2 &&
    p.y >= y - 0.1 &&
    p.y < y + b.floorHeight - 1
  );
}

/** Whether a point is in the open, where it can be seen without looking through a wall. */
export const inTheOpen = (p: { x: number; z: number }): boolean =>
  BUILDINGS.every(
    (b) =>
      Math.abs(p.x - b.position[0]) > b.width / 2 - 0.5 || Math.abs(p.z - b.position[1]) > b.depth / 2 - 0.5,
  );

/** Why a stage holds up production. Red for what has stopped, amber for what slows down. */
export const CAUSE: Record<BottleneckCause, { label: string; color: string }> = {
  FAILURE: { label: 'Fault', color: '#ef4444' },
  SHORTAGE: { label: 'No material', color: '#f59e0b' },
  FULL_BUFFER: { label: 'Output full', color: '#f59e0b' },
  TRANSPORT: { label: 'Late deliveries', color: '#f59e0b' },
  QUEUE: { label: 'Queue', color: '#f59e0b' },
};
