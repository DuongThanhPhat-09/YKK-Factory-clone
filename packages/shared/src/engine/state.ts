import type {
  AlarmDto,
  BatchStatus,
  BuildingId,
  DowntimeDto,
  FaultMode,
  FlowEventDto,
  FlowSample,
  DoorFault,
  DockId,
  DoorState,
  LiftPhase,
  MachineStatus,
  MaintenanceTaskDto,
  MaterialType,
  MovementDto,
  PlacementMap,
  Point3,
  PersonStep,
  ProductId,
  VehicleStatus,
  QualityDto,
  TransportMode,
  TrendPoint,
  TruckPhase,
} from '../index';

/** Minutes of simulated time per engine step. */
export const TICK_MIN = 0.25;
/**
 * The step of the visual simulation while somebody watches. With as many steps a second as before it runs at 3.75 times
 * real time: a cart drives at about 1.6 m/s on screen, a forklift at 1.4, and a door takes about a second.
 */
export const CALM_TICK_MIN = TICK_MIN / 8;
/** Production records are closed and persisted once per bucket. */
export const BUCKET_MIN = 5;
/** Live KPIs use a rolling window of this many closed buckets (60 minutes) plus the open one. */
export const WINDOW_BUCKETS = 12;
export const DAY_MIN = 1440;

export interface Counters {
  /** Planned production time: excludes MAINTENANCE and OFFLINE. */
  planned: number;
  operating: number;
  /** Unplanned stops (FAULT). */
  downtime: number;
  /** Starved or blocked. */
  idle: number;
  total: number;
  good: number;
  energy: number;
}

export const newCounters = (): Counters => ({
  planned: 0,
  operating: 0,
  downtime: 0,
  idle: 0,
  total: 0,
  good: 0,
  energy: 0,
});

export function addCounters(a: Counters, b: Counters): void {
  a.planned += b.planned;
  a.operating += b.operating;
  a.downtime += b.downtime;
  a.idle += b.idle;
  a.total += b.total;
  a.good += b.good;
  a.energy += b.energy;
}

export interface MachineRt {
  status: MachineStatus;
  reason: string | null;
  statusSince: number;
  rng: number;
  health: number;
  temperature: number;
  vibration: number;
  power: number;
  rate: number;
  load: number;
  fault: FaultMode | null;
  /** Minute at which FAULT / WARNING / MAINTENANCE ends by itself. null: until an operator recovers it. */
  until: number | null;
  scenarioFault: boolean;
  idleKind: 'starved' | 'blocked' | null;
  /**
   * While an operator has paused the machine: a warning it had, which comes back on resume with the time it had left.
   * Absent in states saved before machines could be paused.
   */
  held?: { reason: string | null; left: number | null } | null;
  taskId: string | null;
  lastMaintenance: number;
  cur: Counters;
  win: Counters[];
  day: Counters;
  tot: Counters;
}

export interface SlotRt {
  item: string;
  qty: number;
  seq: number;
  /** Batch stored here. */
  batch: string;
}

export interface CraneTask {
  batch: string;
  itemId: string;
  direction: 'INBOUND' | 'OUTBOUND';
  qty: number;
  slot: number;
  remaining: number;
}

export interface WarehouseRt {
  slots: (SlotRt | null)[];
  current: CraneTask | null;
  lastSlot: number;
  /** The crane stands at the output station rather than at `lastSlot`. */
  atStation?: boolean;
  queue: number;
  inboundToday: number;
  outboundToday: number;
  /** Purchase orders on the way. */
  arrivals: { itemId: string; at: number; pallets: number }[];
  /** Pallets delivered but not yet put away. */
  receiving: Record<string, number>;
  recent: MovementDto[];
  rng: number;
}

export type Modifier =
  | { kind: 'stageRate'; stageIds: string[]; factor: number; until: number }
  | { kind: 'crane'; warehouseId: string; factor: number; until: number }
  | { kind: 'transport'; factor: number; until: number }
  | { kind: 'demand'; factor: number; until: number }
  | { kind: 'noSupply'; itemId: string; until: number };

/** A lot of one material. The engine keeps it until it is used up, shipped or scrapped. */
export interface BatchRt {
  id: string;
  mat: MaterialType;
  prod: ProductId | null;
  unit: string;
  /** Available quantity. */
  qty: number;
  /** Quantity reserved by jobs that have not finished. */
  held: number;
  qty0: number;
  rejected: number;
  status: BatchStatus;
  /** Machine or crane it is at, or was last seen at. */
  at: string | null;
  /** Where it is being taken. */
  dest: string | null;
  buf: string | null;
  slot: number | null;
  stage: string | null;
  created: number;
  updated: number;
  /** Mean minute at which its raw material left storage. */
  born: number;
  /** Warehouse item, for raw material on its way to storage. */
  item?: string;
}

export interface JobRt {
  id: string;
  recipe: number;
  qty: number;
  done: number;
  rejected: number;
  /** Random quality factor of this job. */
  qf: number;
  out: string;
  inputs: { batch: string; mat: MaterialType; unit: string; qty: number }[];
  started: number;
}

export interface TransportRt {
  id: string;
  batch: string;
  from: string;
  /** Machine id, or DOCK. */
  to: string;
  mode: TransportMode;
  total: number;
  left: number;
  held: boolean;
  started: number;
  /** A batch that does not fit on one vehicle makes several trips. It arrives when all of them have. */
  trips: TripRt[];
  /** A machine is standing still for it. */
  urgent?: boolean;
  /** Why it cannot go on, and when to try again. */
  note: string | null;
  retry: number | null;
}

export interface TripRt {
  /** Containers. */
  n: number;
  vehicle: string | null;
  state: 'WAITING' | 'ASSIGNED' | 'LOADED' | 'DONE';
}

export type Goal = 'SOURCE' | 'DEST' | 'HOME';

/** A part of the timetable of a vehicle, from t0 to t1 on the clock of the fleet. In between, it waits. */
export type StepRt = { t0: number; t1: number; goal: Goal } & (
  | {
      kind: 'drive';
      path: Point3[];
      /** Metres along the path by time. */
      knots: [t: number, s: number][];
      /** When it was planned. */
      since?: number;
    }
  /** On the spot, from one direction to another. */
  | { kind: 'turn'; at: Point3; heading: number; to: number }
  | {
      kind: 'work';
      what: 'LOAD' | 'UNLOAD' | 'STAY';
      /** Transport that this is for. */
      tr?: string;
      at: Point3;
      heading: number;
      begun?: boolean;
      done?: boolean;
    }
  /** The path is as in a RouteLeg. */
  | { kind: 'lift'; buildingId: BuildingId; path: Point3[]; heading: number }
);

export interface VehicleRt {
  id: string;
  /** Scene coordinates. The only place a vehicle's position is kept. */
  pos: Point3;
  heading: number;
  speed: number;
  /** Its timetable. Empty when it has nothing to do. */
  steps: StepRt[];
  trip: { tr: string; n: number } | null;
  /** The trip after that, if it is known. */
  next?: { tr: string; n: number };
  status: VehicleStatus;
  note: string | null;
  /** There is no way to its goal. */
  blocked?: { note: string; retry: number };
  /** Minutes it has been waiting. */
  waited: number;
  /** Time on the clock of the fleet before which it is not asked again to collect something. */
  tried?: number;
}

export interface LiftRt {
  buildingId: BuildingId;
  y: number;
  vehicle: string | null;
  phase: LiftPhase;
  /** Share of the time it was in use lately. */
  use: number;
}

export interface DoorRt {
  id: string;
  /** How far open, 0..1. */
  open: number;
  state: DoorState;
  /** Out of service, as simulated from the door card: which fault. Saved states from before V3.4 hold true or false. */
  fault: DoorFault | null;
  /**
   * Vehicles that could not stop short of the door when it failed, and that its opening then did not clear: it opens
   * for them as far as it goes, and holds. Absent in states saved before V3.4.
   */
  release?: string[];
  vehicle: string | null;
  /** Fleet clock times at which vehicles left the doorway, over the last hour. */
  passes: number[];
}

/** Quantity in and out of a buffer. */
export type Io = [inQty: number, outQty: number];

export interface FlowRt {
  seq: { batch: number; job: number; transport: number; event: number };
  batches: Record<string, BatchRt>;
  /** Batch ids per buffer, oldest first. */
  lots: Record<string, string[]>;
  jobs: Record<string, JobRt>;
  transports: TransportRt[];
  vehicles: VehicleRt[];
  lifts: LiftRt[];
  /** Automatic doors, in the order of DOORS. Missing in snapshots from before there were any. */
  doors: DoorRt[];
  /** Minutes of transport so far: stands still while transport is interrupted. */
  clock: number;
  /** Share of vehicles held up lately, by floor. */
  jam: Record<string, number>;
  /** Delivered raw material waiting to be put away, per warehouse item. */
  dock: Record<string, string[]>;
  truck: { loaded: string[]; left: number | null };
  /** Minute since which a machine has had nothing to do. */
  waiting: Record<string, number>;
  /** Output so far per stage and product, to share capacity between products. */
  made: Record<string, number>;
  io: Record<string, { cur: Io; win: Io[] }>;
  /** Inspected and rejected quantity per closed bucket, then the open one. */
  inspected: { cur: [number, number]; win: [number, number][] };
  /** Job durations since the last sample, per department: total minutes, count. */
  jobMin: Record<string, [number, number]>;
  lead: number[];
  rejects: { id: string; until: number }[];
  recent: FlowEventDto[];
}

/** A road truck of the visual simulation, and how long it has been in its phase. */
export interface TruckRt {
  id: string;
  dock: DockId;
  bay: number;
  phase: TruckPhase;
  t: number;
  /** Pallets it has on board, or is loading or unloading, by their place in the bay. */
  pallets: string[];
  /** How many of them have been moved, and whether that is finished. */
  moved: number;
  done?: boolean;
}

/** Only in the visual simulation. */
export interface ShowRt {
  trucks: TruckRt[];
  /** Batch on each place of the docks. */
  spots: Record<DockId, (string | null)[]>;
  /** Place to be used next. */
  next: Record<DockId, number>;
  truck: number;
  crew: CrewRt;
}

/** Somebody on foot (see people.ts). */
export interface PersonRt {
  id: string;
  /** Its timetable. The last step lasts until there is another one. */
  steps: PersonStep[];
  /** Tasks planned so far, counted on from round to round. */
  tasks: number;
  /** Where the box is after the last step. Null: in their hands. */
  box: string | null;
}
export interface CrewRt {
  people: PersonRt[];
  /** Crossings walked over, how many of them a vehicle made way at, and the longest wait at one, in minutes. */
  crossed: number;
  yielded: number;
  longest: number;
  /** Times that somebody had to stay, as there was no way. */
  stayed: number;
}

export interface EngineState {
  version: 1;
  seed: number;
  t: number;
  tick: number;
  seq: number;
  machines: Record<string, MachineRt>;
  buffers: Record<string, number>;
  warehouses: Record<string, WarehouseRt>;
  /** Open alarms by condition key. */
  alarms: Record<string, AlarmDto>;
  alarmsRaised: number;
  tasks: Record<string, MaintenanceTaskDto>;
  downtime: Record<string, DowntimeDto>;
  mods: Modifier[];
  scenario: { id: string; name: string; endsAt: number } | null;
  /** Demand not yet shipped, per product. Negative: shipped ahead of demand. */
  owed: Record<string, number>;
  shippedToday: number;
  shippedTotal: number;
  trend: TrendPoint[];
  trendAcc: Record<string, number>;
  /** Machines that were moved from where they stand by default. */
  layout?: PlacementMap;
  flow: FlowRt;
  /** Present in the visual simulation (see show.ts). */
  show?: ShowRt;
}

export interface JobRow {
  id: string;
  machineId: string;
  stageId: string;
  batchId: string;
  status: 'PROCESSING' | 'COMPLETED';
  quantity: number;
  good: number;
  rejected: number;
  startMinute: number;
  endMinute: number | null;
}

export interface TransportRow {
  id: string;
  batchId: string;
  quantity: number;
  fromId: string;
  toId: string;
  mode: string;
  startMinute: number;
  endMinute: number | null;
}

export interface BucketRow {
  machineId: string;
  simMinute: number;
  counters: Counters;
  temperature: number;
  vibration: number;
  power: number;
}

export interface EngineEvents {
  states: { machineId: string; simMinute: number; status: MachineStatus; reason: string | null }[];
  alarms: Map<string, AlarmDto>;
  downtime: Map<string, DowntimeDto>;
  tasks: Map<string, MaintenanceTaskDto>;
  movements: MovementDto[];
  buckets: BucketRow[];
  batches: Map<string, BatchRt>;
  links: { parentId: string; childId: string; quantity: number; simMinute: number }[];
  jobs: Map<string, JobRow>;
  transports: Map<string, TransportRow>;
  flow: FlowEventDto[];
  quality: QualityDto[];
  samples: FlowSample[];
}

export const newEvents = (): EngineEvents => ({
  states: [],
  alarms: new Map(),
  downtime: new Map(),
  tasks: new Map(),
  movements: [],
  buckets: [],
  batches: new Map(),
  links: [],
  jobs: new Map(),
  transports: new Map(),
  flow: [],
  quality: [],
  samples: [],
});
