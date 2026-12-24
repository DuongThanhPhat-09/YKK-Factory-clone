/**
 * Material flow model: what is moved, in which lots, and where each kind of stock waits.
 * Every quantity is fictional. Nothing here describes a real process, recipe or capacity.
 */
import type { DoorFault } from './doors';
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
import type { PersonLive } from './people';
import type { VehicleStatus, VehicleType } from './vehicles';

export const MATERIAL_TYPES = [
  'YARN',
  'WOVEN_TAPE',
  'DYED_TAPE',
  'PLASTIC_MATERIAL',
  'COIL_ELEMENTS',
  'PLASTIC_ELEMENTS',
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

export const MATERIALS: MaterialDef[] = [
  mat('YARN', 'Yarn', 'kg', 'raw'),
  mat('WOVEN_TAPE', 'Woven tape', 'm', 'intermediate'),
  mat('DYED_TAPE', 'Dyed tape', 'm', 'intermediate'),
  mat('PLASTIC_MATERIAL', 'Plastic material', 'kg', 'raw'),
  mat('COIL_ELEMENTS', 'Coil elements', 'm', 'intermediate'),
  mat('PLASTIC_ELEMENTS', 'Plastic elements', 'm', 'intermediate'),
  mat('METAL_MATERIAL', 'Metal material', 'kg', 'raw'),
  mat('METAL_ELEMENTS', 'Metal elements', 'm', 'intermediate'),
  mat('SLIDER_COMPONENTS', 'Slider components', 'pcs', 'intermediate'),
  mat('SLIDER', 'Sliders', 'pcs', 'intermediate'),
  mat('ZIPPER_CHAIN', 'Zipper chain', 'm', 'intermediate'),
  mat('ASSEMBLED_ZIPPER', 'Assembled zippers', 'pcs', 'intermediate'),
  mat('INSPECTED_ZIPPER', 'Inspected zippers', 'pcs', 'intermediate'),
  mat('PACKAGED_ZIPPER', 'Packaged zippers', 'pcs', 'finished'),
];
export const materialById: ReadonlyMap<string, MaterialDef> = new Map(MATERIALS.map((m) => [m.id, m]));

/** First match wins. */
const BUFFER_MATERIAL: [prefix: string, MaterialType][] = [
  ['yarn-', 'YARN'],
  ['zinc-', 'METAL_MATERIAL'],
  ['sld-feed', 'METAL_MATERIAL'],
  ['mono-', 'PLASTIC_MATERIAL'],
  ['pom-', 'PLASTIC_MATERIAL'],
  ['wire-', 'METAL_MATERIAL'],
  ['greige', 'WOVEN_TAPE'],
  ['dyed', 'DYED_TAPE'],
  ['dried', 'DYED_TAPE'],
  ['tape-', 'DYED_TAPE'],
  ['sld-parts', 'SLIDER_COMPONENTS'],
  ['sld-surfaced', 'SLIDER_COMPONENTS'],
  ['sld-', 'SLIDER'],
  ['col-elem', 'COIL_ELEMENTS'],
  ['vis-wip1', 'PLASTIC_ELEMENTS'],
  ['met-elem', 'METAL_ELEMENTS'],
  ['col-', 'ZIPPER_CHAIN'],
  ['vis-', 'ZIPPER_CHAIN'],
  ['met-', 'ZIPPER_CHAIN'],
  ['zip-', 'ASSEMBLED_ZIPPER'],
  ['srt-', 'INSPECTED_ZIPPER'],
  ['pck-', 'PACKAGED_ZIPPER'],
  ['fg-', 'PACKAGED_ZIPPER'],
];

/** The material type stocked in each buffer. */
export const bufferMaterial: ReadonlyMap<string, MaterialType> = new Map(
  BUFFERS.map((b) => {
    const hit = BUFFER_MATERIAL.find(([prefix]) => b.id.startsWith(prefix));
    if (!hit) throw new Error(`Buffer ${b.id} has no material type`);
    return [b.id, hit[1]];
  }),
);

/** The zipper product a buffer is dedicated to, or null when several products share it. */
export function bufferProduct(id: string): ProductId | null {
  const own = PRODUCTS.find((p) => id.endsWith(`-${p.id}`));
  if (own) return own.id;
  if (id.startsWith('col-') || id === 'mono-line') return 'coil';
  if (id.startsWith('vis-') || id.startsWith('pom-')) return 'plastic';
  if (id.startsWith('met-') || id === 'wire-line') return 'metal';
  return null;
}

const itemBuffer = (item: WarehouseItemDef): string =>
  item.sink.kind === 'buffer' ? item.sink.buffer : item.source.kind === 'buffer' ? item.source.buffer : '';
export const itemMaterial = (item: WarehouseItemDef): MaterialType => bufferMaterial.get(itemBuffer(item))!;
export const itemProduct = (item: WarehouseItemDef): ProductId | null => bufferProduct(itemBuffer(item));

/** Output quantity of one production job, in the output unit of the stage. */
export const BATCH_QTY: Record<string, number> = {
  'wvg-yarn': 15,
  'wvg-weave': 150,
  'wvg-collect': 600,
  'wvg-insp': 600,
  'dye-dye': 400,
  'dye-dry': 400,
  'dye-insp': 600,
  'sld-prep': 4,
  'sld-form': 1000,
  'sld-surf': 1500,
  'sld-assy': 1000,
  'sld-insp': 1500,
  'sld-sort': 1500,
  'col-form': 60,
  'col-chain': 120,
  'col-insp': 120,
  'vis-feed': 3,
  'vis-mold': 60,
  'vis-chain': 120,
  'vis-insp': 120,
  'met-elem': 50,
  'met-chain': 100,
  'met-insp': 100,
  'pck-finish': 600,
  'pck-sort': 800,
  'pck-pack': 600,
  'pck-label': 800,
};
/** A job starts with at least this share of a full batch. */
export const MIN_BATCH = 0.5;

/** Stages that inspect. What they reject becomes a batch of its own; elsewhere it is process scrap. */
export const INSPECTION_STAGES: readonly string[] = [
  'wvg-insp',
  'dye-insp',
  'sld-insp',
  'col-insp',
  'vis-insp',
  'met-insp',
  'pck-sort',
];

const DECIMALS: Record<string, number> = { kg: 3, m: 2, pcs: 0 };
/** Rounds to the precision in which a unit is counted. */
export function roundQty(q: number, unit: string, how: 'round' | 'floor' = 'round'): number {
  const k = 10 ** (DECIMALS[unit] ?? 3);
  return Math[how](q * k + (how === 'floor' ? 1e-6 : 0)) / k;
}

export class UnitError extends Error {}

/** Quantity of one input a recipe needs to make `qty` units. Rejects units the stock is not counted in. */
export function inputFor(
  recipe: Recipe,
  buffer: string,
  qty: number,
  unit: string = bufferById.get(recipe.output)!.unit,
): number {
  const out = bufferById.get(recipe.output)!;
  if (unit !== out.unit) throw new UnitError(`${out.name} is counted in ${out.unit}, not in ${unit}`);
  if (!(qty >= 0)) throw new UnitError(`Invalid quantity ${qty}`);
  const line = recipe.inputs.find((i) => i.buffer === buffer);
  if (!line) throw new UnitError(`${out.name} is not made from ${buffer}`);
  return qty * line.perUnit;
}

export interface BomLine {
  id: string;
  stageId: string;
  productId: ProductId | null;
  input: MaterialType;
  inputBuffer: string;
  inputUnit: string;
  /** Input quantity per output unit. */
  perUnit: number;
  output: MaterialType;
  outputBuffer: string;
  outputUnit: string;
  /** Expected share of good output while the machine is in good condition. */
  yield: number;
}

const yieldOf = (stageId: string) => {
  const m = MACHINES.find((x) => x.stageId === stageId);
  return m ? 1 - PROFILES[m.type].defectRate : 1;
};

/** Bill of materials, derived from the recipes the engine runs. */
export const BOM: BomLine[] = STAGES.flatMap((s) =>
  s.recipes.flatMap((r) =>
    r.inputs.map((i) => ({
      id: `${s.id}:${r.output}:${i.buffer}`,
      stageId: s.id,
      productId: r.productId ?? bufferProduct(r.output),
      input: bufferMaterial.get(i.buffer)!,
      inputBuffer: i.buffer,
      inputUnit: bufferById.get(i.buffer)!.unit,
      perUnit: i.perUnit,
      output: bufferMaterial.get(r.output)!,
      outputBuffer: r.output,
      outputUnit: bufferById.get(r.output)!.unit,
      yield: yieldOf(s.id),
    })),
  ),
);

const usersOf = (buffer: string): string[] => {
  const stages = STAGES.filter((s) => s.recipes.some((r) => r.inputs.some((i) => i.buffer === buffer)));
  const stores = WAREHOUSES.filter((w) =>
    w.items.some((i) => i.source.kind === 'buffer' && i.source.buffer === buffer),
  );
  return [
    ...MACHINES.filter((m) => stages.some((s) => s.id === m.stageId)).map((m) => m.id),
    ...stores.map((w) => w.machineId),
  ];
};
/** Machines that draw on each buffer. Stock waits beside one of them. */
export const bufferUsers: ReadonlyMap<string, string[]> = new Map(BUFFERS.map((b) => [b.id, usersOf(b.id)]));

/** Buffers that a stage or a store fills from this one. */
const nextBuffers = (buffer: string): string[] => [
  ...STAGES.flatMap((s) =>
    s.recipes.filter((r) => r.inputs.some((i) => i.buffer === buffer)).map((r) => r.output),
  ),
  ...WAREHOUSES.flatMap((w) =>
    w.items.flatMap((i) =>
      i.source.kind === 'buffer' && i.source.buffer === buffer && i.sink.kind === 'buffer'
        ? [i.sink.buffer]
        : [],
    ),
  ),
];

/** Producing departments that depend on a buffer, directly or further down the line, nearest first. */
export function dependents(buffer: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  let layer = [buffer];
  while (layer.length > 0) {
    const next: string[] = [];
    for (const b of layer) {
      if (seen.has(b)) continue;
      seen.add(b);
      for (const id of bufferUsers.get(b) ?? []) {
        const d = machineById.get(id)!.departmentId;
        if (!out.includes(d) && departmentById.get(d)!.outputStage !== null) out.push(d);
      }
      next.push(...nextBuffers(b));
    }
    layer = next;
  }
  return out;
}

/** Stages that can still use a batch from this buffer, in order. */
export function stagesAfter(buffer: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let layer = [buffer];
  while (layer.length > 0) {
    for (const b of layer) {
      seen.add(b);
      for (const s of STAGES)
        if (s.recipes.some((r) => r.inputs.some((i) => i.buffer === b)) && !out.includes(s.name))
          out.push(s.name);
    }
    layer = layer.flatMap(nextBuffers).filter((b) => !seen.has(b));
  }
  return out;
}

export const stageOf = (machineId: string): StageDef | undefined =>
  STAGES.find((s) => s.id === machineById.get(machineId)?.stageId);

// ------------------------------------------------------------------ live data

export const BATCH_STATUSES = [
  'IN_STORAGE',
  'WAITING',
  'IN_TRANSIT',
  'PROCESSING',
  'COMPLETED',
  'REJECTED',
  'BLOCKED',
] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const FLOW_EVENTS = [
  'MATERIAL_RECEIVED',
  'MATERIAL_RESERVED',
  'TRANSPORT_STARTED',
  'TRANSPORT_COMPLETED',
  'PROCESS_STARTED',
  'PROCESS_COMPLETED',
  'MATERIAL_CONSUMED',
  'MATERIAL_PRODUCED',
  'QUALITY_REJECTED',
  'MACHINE_BLOCKED',
  'MACHINE_RECOVERED',
  'INVENTORY_SHORTAGE',
  'TRANSPORT_BLOCKED',
] as const;
export type FlowEventType = (typeof FLOW_EVENTS)[number];

/** What a machine is doing from the material point of view. */
export type FlowState =
  'IDLE' | 'WAITING_FOR_MATERIAL' | 'PROCESSING' | 'BLOCKED' | 'PAUSED' | 'FAULT' | 'MAINTENANCE' | 'OFFLINE';

export function flowStateOf(
  status: MachineStatus,
  idleKind: 'starved' | 'blocked' | null,
  hasJob: boolean,
): FlowState {
  if (status === 'PAUSED' || status === 'FAULT' || status === 'MAINTENANCE' || status === 'OFFLINE')
    return status;
  if (hasJob) return 'PROCESSING';
  if (idleKind === 'starved') return 'WAITING_FOR_MATERIAL';
  return idleKind === 'blocked' ? 'BLOCKED' : 'IDLE';
}

export type TransportMode = 'CART' | 'LIFT' | 'YARD' | 'CRANE' | 'DOCK' | 'TRUCK';

export interface BatchDto {
  id: string;
  material: MaterialType;
  product: ProductId | null;
  /** Quantity still there. 0 once everything has been used. */
  quantity: number;
  initialQuantity: number;
  unit: string;
  status: BatchStatus;
  /** Machine or storage crane the batch is at, or was last seen at. */
  machineId: string | null;
  departmentId: string | null;
  /** Readable position, e.g. "Weaving Machine 02". */
  location: string;
  /** Stage that made it. */
  stage: string | null;
  destination: string | null;
  /** Stock the batch belongs to or is heading for. */
  buffer: string | null;
  slot: number | null;
  createdAt: number;
  updatedAt: number;
  /** Quantity rejected while it was made. */
  rejected: number;
}

export interface TransportLive {
  id: string;
  batchId: string;
  material: MaterialType;
  product: ProductId | null;
  quantity: number;
  /** Machine ids; "DOCK" for the shipping dock, "RECV" for the receiving dock. */
  from: string;
  to: string;
  mode: TransportMode;
  /** 0..1 */
  progress: number;
  totalMin: number;
  /** Minutes of progress per simulated minute. 0 while it cannot move. */
  pace: number;
  /** Waiting because the destination is full. */
  held: boolean;
  /** Containers the batch fills; how many still stand at the source, and how many have arrived. */
  containers: number;
  waiting: number;
  delivered: number;
  /** Vehicles carrying it, or on their way to collect it. */
  vehicles: string[];
  /** Why it cannot go on, if it cannot. */
  note: string | null;
}

/** A road truck and its pallets, by their place in the bay. They are on board, or being loaded or unloaded. */
export interface TruckLive {
  id: string;
  dock: 'DOCK' | 'RECV';
  bay: number;
  phase: 'ARRIVING' | 'DOCKED' | 'HANDLING' | 'LEAVING';
  /** Of the phase, 0..1. */
  progress: number;
  pallets: { batchId: string; material: MaterialType; product: ProductId | null; containers: number }[];
}

export interface VehicleLive {
  id: string;
  type: VehicleType;
  status: VehicleStatus;
  /** What it is waiting for, or why it cannot go on. */
  note: string | null;
  /** Floor it is on, or YARD. */
  floorId: string;
  /** Scene coordinates of the point on the floor under its middle. */
  position: [number, number, number];
  /** Direction it faces: angle from +x towards +z. */
  heading: number;
  /** Metres per simulated minute. */
  speed: number;
  /**
   * What it did since the last message: the ways it drove, the turns it made and the lifts it rode, with their
   * timetables, so that it is drawn right on its way at any time. Empty if it stood still all the time.
   */
  motion: MotionPiece[];
  /** Containers on board over that time: t, n, t, n, ... between which the number changes evenly. Empty if it did not change. */
  cargo: number[];
  goal: 'SOURCE' | 'DEST' | 'HOME' | null;
  from: string | null;
  to: string | null;
  transportId: string | null;
  batchId: string | null;
  material: MaterialType | null;
  product: ProductId | null;
  /** Size of its load, once it is being loaded. */
  containers: number;
  /** Containers on board. Not whole while one is being handed over. */
  aboard: number;
  /** What is not on board has been delivered, rather than not yet collected. */
  unloading: boolean;
}

/** A place where vehicles load or unload. */
export interface StationLive {
  id: string;
  /** Machine, or DOCK. */
  machineId: string;
  side: 'IN' | 'OUT';
  /** Vehicles at a time, and the minutes one needs. */
  capacity: number;
  minutes: number;
  vehicleId: string | null;
  /** Vehicles that wait in front of it, and all that are on their way, in order. */
  queue: string[];
  expected: string[];
}

export type LiftPhase = 'IDLE' | 'CALLED' | 'BOARDING' | 'MOVING' | 'LEAVING';

/**
 * An automatic door. BLOCKED: held open because something stands in the doorway. FAULT: out of service, as simulated
 * from the door card; it stays where it is, and no vehicle is sent through it.
 */
export type DoorState = 'CLOSED' | 'OPENING' | 'OPEN' | 'CLOSING' | 'BLOCKED' | 'FAULT';

export interface DoorLive {
  id: string;
  state: DoorState;
  /** How far open, 0..1. */
  open: number;
  /** Vehicle passing or about to pass. */
  vehicleId: string | null;
  /** Vehicles waiting in front of it. */
  queue: number;
  /** Opening over the time of the message: t, open, t, open, ... between which it changes evenly. */
  motion: number[];
  /** Vehicles through it over the last hour. */
  passes: number;
  /** Simulated fault, if it is out of service. */
  fault: DoorFault | null;
  /** Vehicles that could not stop when it failed, for which it opens before it holds (the safety interlock). */
  release: string[];
  /**
   * What its safety sensors see, by vehicle: coming up to it (within DOOR_SENSE_M of the doorway), in the doorway, and
   * driving away on the other side. It does not close while anybody is in the doorway.
   */
  sensors: DoorSensors;
  /**
   * Every pass by the door over the time of the message: when the vehicle is sensed, reaches the doorway, has left it
   * and is out of reach on the other side. With `standing`, a vehicle standing in the doorway at the end, what the
   * sensors see at any moment of the message (see sensorsAt), so that they can be shown with the door as it is drawn.
   */
  zones: DoorZone[];
  standing: string | null;
}

export interface DoorSensors {
  approach: string[];
  threshold: string[];
  exit: string[];
}

export interface DoorZone {
  v: string;
  sense: number;
  enter: number;
  leave: number;
  gone: number;
}

/** What the sensors of a door see at time `t`, from its passes and who stands in its doorway. */
export function sensorsAt(zones: readonly DoorZone[], standing: string | null, t: number): DoorSensors {
  const out: DoorSensors = { approach: [], threshold: [], exit: [] };
  for (const c of zones) {
    const zone =
      t < c.sense
        ? null
        : t < c.enter
          ? 'approach'
          : t <= c.leave
            ? 'threshold'
            : t <= c.gone
              ? 'exit'
              : null;
    if (zone && !out[zone].includes(c.v)) out[zone].push(c.v);
  }
  if (standing && !out.threshold.includes(standing)) out.threshold.push(standing);
  return out;
}

/** How transport is doing as a whole. */
export interface LogisticsLive {
  vehicles: number;
  /** Driving, loading or unloading. */
  active: number;
  waiting: number;
  blocked: number;
  idle: number;
  /** Vehicles on the way with a load. */
  loaded: number;
  /** Transports under way, and loads that wait for a vehicle. */
  deliveries: number;
  unassigned: number;
  /** Transports that a machine is standing still for. */
  urgent: number;
  /** Loading stations: in use, vehicles queueing, and the busiest ones. */
  stations: {
    busy: number;
    queued: number;
    top: { machineId: string; side: 'IN' | 'OUT'; busy: boolean; queue: number }[];
  };
  /** Congestion is the share of vehicles held up there lately, 0..1. */
  floors: { floorId: string; moving: number; waiting: number; congestion: number }[];
}

export interface LiftLive {
  buildingId: BuildingId;
  /** Height of the platform in the scene. */
  y: number;
  vehicleId: string | null;
  phase: LiftPhase;
  /** Vehicles that wait for it. */
  queue: number;
  /** Share of the time it was in use lately, 0..1. */
  use: number;
}

export interface JobLive {
  id: string;
  batchId: string;
  material: MaterialType;
  product: ProductId | null;
  quantity: number;
  progress: number;
  rejected: number;
  startedAt: number;
  inputs: { batchId: string; material: MaterialType; quantity: number; unit: string }[];
}

export interface QueueLive {
  state: FlowState;
  job: JobLive | null;
  /** Batches waiting beside the machine. */
  waiting: string[];
  /** Full batches the stage's input stock can hold, and holds now. */
  capacity: number;
  length: number;
  /** Minutes of work waiting for the stage. */
  coverMin: number;
}

export interface DependencyLive {
  buffer: string;
  name: string;
  unit: string;
  level: number;
  capacity: number;
  inTransit: number;
  inRate: number;
  outRate: number;
  /** Minutes until empty at present rates. null when the stock is not falling or there is too little history. */
  shortageMin: number | null;
  /** Machines waiting for it now. */
  waiting: string[];
  /** Departments that depend on it, nearest first. */
  affected: string[];
}

/**
 * How a department keeps up with what it is given and with what is asked of it. Every figure comes from the
 * simulation: machine counters over the last hour, buffer levels and their in and out rates, stored pallets.
 */
export type BalanceFlag =
  /** Runs near its capacity, and the departments after it could use more. */
  | 'BOTTLENECK'
  /** Could not keep up even at full speed: its capacity is below what follows can use. */
  | 'UNDER_CAPACITY'
  /** A third or more of its machines wait for material. */
  | 'STARVED'
  /** A third or more of its machines cannot put their output down. */
  | 'BLOCKED'
  /** Its output piles up: the buffers it fills are nearly full. */
  | 'EXCESS_WIP'
  /** An input runs out soon, or already has. */
  | 'SHORTAGE';

export interface BalanceInput {
  buffer: string;
  name: string;
  unit: string;
  level: number;
  inRate: number;
  outRate: number;
  shortageMin: number | null;
}

export interface BalanceLive {
  departmentId: string;
  /** Unit of its output: m, pcs, kg, or pallet movements for a warehouse. */
  unit: string;
  /** Good output per minute over the last hour. */
  outputRate: number;
  /** Output per minute of its machines in working order, at their ideal rate. */
  capacity: number;
  /**
   * What the departments it feeds could use per minute at their own capacity (customer demand for packing). Null
   * where that does not apply.
   */
  demand: number | null;
  /** Its output that waits to be used: in its output buffers, on the way and in storage. */
  inventory: number;
  /** How full its output buffers (for a warehouse, its rack) are, 0..1. */
  bufferUse: number;
  /** Material it takes in from other departments. */
  inputs: BalanceInput[];
  machines: number;
  starved: number;
  blocked: number;
  /** Longest a machine of it has stood waiting so far, minutes. */
  waitingMin: number;
  /** Earliest an input runs out at present rates: 0 when one has. Null when none is running out. */
  shortageMin: number | null;
  flags: BalanceFlag[];
  /** What the figures say, in a sentence. */
  note: string;
  /** For a warehouse that has none of an item it could hand out: why. Null otherwise. */
  stockNote: string | null;
}

export type BottleneckCause = 'FAILURE' | 'QUEUE' | 'SHORTAGE' | 'FULL_BUFFER' | 'TRANSPORT';

export interface BottleneckLive {
  stageId: string;
  stage: string;
  /** Machine to look at first. */
  machineId: string;
  machineIds: string[];
  departmentId: string;
  cause: BottleneckCause;
  /** 0..1 */
  score: number;
  queue: number;
  queueCapacity: number;
  utilization: number;
  throughput: number;
  capacity: number;
  unit: string;
  /** How long the machine has stood still; where work is queueing, how long the queue takes to clear. */
  waitMin: number;
  downstream: string[];
  evidence: string;
}

export interface FlowStats {
  /** Raw material in storage and at the lines, kg. */
  rawKg: number;
  /** Batches between raw material and finished goods. */
  wipBatches: number;
  /** Finished zippers in the shipping warehouse, pcs. */
  finishedPcs: number;
  activeTransfers: number;
  processing: number;
  waiting: number;
  stored: number;
  blockedMachines: number;
  shortages: number;
  /** Packed zippers per minute over the last 15 minutes. */
  throughput: number;
  /** Mean age of the material in recently stored pallets, minutes. null until some are stored. */
  leadTimeMin: number | null;
  /** Share rejected at inspection over the last 60 minutes. */
  rejectRate: number;
}

export interface FlowEventDto {
  id: string;
  simMinute: number;
  type: FlowEventType;
  machineId: string | null;
  batchId: string | null;
  quantity: number | null;
  unit: string | null;
  /** Other batches involved. */
  related: string[];
  note: string | null;
}

export interface FlowLive {
  /** Batches outside the storage racks. */
  batches: BatchDto[];
  transports: TransportLive[];
  vehicles: VehicleLive[];
  /** Steps of the vehicle timetables since the last message, and the simulated minutes between two of them. */
  samples: number;
  sampleMin: number;
  /** Simulated transport time that the message begins at, and that it reaches. */
  window: { from: number; to: number };
  lifts: LiftLive[];
  doors: DoorLive[];
  logistics: LogisticsLive;
  machines: Record<string, QueueLive>;
  dependencies: DependencyLive[];
  bottlenecks: BottleneckLive[];
  /** Supply and demand per department. */
  balance: BalanceLive[];
  stats: FlowStats;
  /** The shipping truck: pallets loaded, and how far it has driven once it leaves. */
  truck: { loaded: number; capacity: number; progress: number | null; totalMin: number };
  /** Road trucks with their pallets. Only in the visual simulation, which has no `truck`. */
  trucks?: TruckLive[];
  /** People on foot. Only in the visual simulation. */
  people?: PersonLive[];
  /** Raw material deliveries on the way. */
  deliveries: { itemId: string; pallets: number; inMin: number }[];
  /** Latest events, newest first. */
  events: FlowEventDto[];
}

export interface FlowSample {
  t: number;
  rawKg: number;
  wipBatches: number;
  finishedPcs: number;
  activeTransfers: number;
  waiting: number;
  processing: number;
  blockedMachines: number;
  shortages: number;
  throughput: number;
  leadTimeMin: number | null;
  /** Good output of each department, in its own unit per minute. */
  flow: Record<string, number>;
  /** Batches standing in each department. */
  stock: Record<string, number>;
  /** Mean minutes per job that finished in the period, by department. */
  jobMin: Record<string, number>;
  bottleneck: {
    stageId: string;
    stage: string;
    departmentId: string;
    cause: BottleneckCause;
    score: number;
  } | null;
}

export interface TraceNode {
  batch: BatchDto;
  /** 0 is the batch asked for, negative is earlier, positive is later. */
  level: number;
}
export interface TraceLink {
  parentId: string;
  childId: string;
  quantity: number;
}

export interface QualityDto {
  batchId: string;
  machineId: string;
  simMinute: number;
  inspected: number;
  good: number;
  rejected: number;
  defectRate: number;
}

export interface BatchDetailDto {
  batch: BatchDto;
  /** Whether the simulation still holds it. */
  active: boolean;
  history: FlowEventDto[];
  nodes: TraceNode[];
  links: TraceLink[];
  /** The trace was cut off at the size limit. */
  truncated: boolean;
  quality: QualityDto | null;
  nextStages: string[];
}

export interface BatchPage {
  total: number;
  batches: BatchDto[];
}
