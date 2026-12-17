import type { FlowLive } from './flow';

export const MACHINE_STATUSES = [
  'RUNNING',
  'IDLE',
  'WARNING',
  'PAUSED',
  'FAULT',
  'MAINTENANCE',
  'OFFLINE',
] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];

/** Statuses in which a machine makes nothing, whatever material it has: it holds its work where it is. */
export const HALTED_STATUSES: ReadonlySet<MachineStatus> = new Set<MachineStatus>([
  'PAUSED',
  'FAULT',
  'MAINTENANCE',
  'OFFLINE',
]);
export const isHalted = (status: string): boolean => HALTED_STATUSES.has(status as MachineStatus);

export const STATUS_COLORS: Record<MachineStatus, string> = {
  RUNNING: '#10B981',
  IDLE: '#FACC15',
  WARNING: '#F97316',
  /** Amber: stopped on purpose, by an operator. Not red, which is kept for faults. */
  PAUSED: '#F5A524',
  FAULT: '#EF4444',
  MAINTENANCE: '#3B82F6',
  OFFLINE: '#6B7280',
};

export type BuildingId = 'F1' | 'F2' | 'F3';
export type Severity = 'INFO' | 'WARNING' | 'CRITICAL';
export type AlarmStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

/** Visual + behavioural archetype of a machine. All archetypes are conceptual. */
export type MachineType =
  | 'materialPrep'
  | 'formingPress'
  | 'surfaceLine'
  | 'rotaryAssembly'
  | 'inspection'
  | 'sorter'
  | 'yarnCreel'
  | 'loom'
  | 'tapeCollector'
  | 'dyeing'
  | 'dryer'
  | 'coilFormer'
  | 'chainAssembly'
  | 'pelletFeeder'
  | 'molding'
  | 'metalElement'
  | 'finishing'
  | 'packer'
  | 'labeler'
  | 'asrs';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface FloorDef {
  id: string;
  buildingId: BuildingId;
  level: 1 | 2;
  name: string;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  focus: string;
  /** World position of the footprint centre. */
  position: [number, number];
  width: number;
  depth: number;
  floorHeight: number;
  floors: FloorDef[];
}

export interface DepartmentDef {
  id: string;
  name: string;
  short: string;
  buildingId: BuildingId;
  floorId: string;
  color: string;
  /** Zone in floor-local coordinates. */
  zone: Rect;
  unit: string;
  /** Stage whose good output counts as department output. null for storage departments. */
  outputStage: string | null;
  source: 'reference' | 'assumption';
  description: string;
}

export interface LineDef {
  id: string;
  name: string;
  departmentId: string;
}

export interface MachineDef {
  id: string;
  name: string;
  type: MachineType;
  stageId: string;
  buildingId: BuildingId;
  floorId: string;
  departmentId: string;
  lineId: string;
  idealRate: number;
  targetRate: number;
  unit: string;
  x: number;
  z: number;
  rotation: number;
}

export interface MachinePlacement {
  machineId: string;
  x: number;
  z: number;
  rotation: number;
}

export type FaultCategory = 'Mechanical' | 'Electrical' | 'Process' | 'Thermal' | 'Jam / blockage';

export interface FaultMode {
  code: string;
  category: FaultCategory;
  text: string;
}

export interface MachineProfile {
  label: string;
  /** Footprint width (local x) and depth (local z), metres. */
  footprint: [number, number];
  height: number;
  nominalTemp: number;
  warnTemp: number;
  nominalVib: number;
  warnVib: number;
  powerIdle: number;
  powerRun: number;
  mtbfMin: number;
  mttrMin: number;
  defectRate: number;
  faults: FaultMode[];
  warning: FaultMode & { sensor: 'temperature' | 'vibration' };
}

export interface MachineLive {
  status: MachineStatus;
  /** Why the machine is in its present state (e.g. "Starved: Dyed tape"). */
  reason: string | null;
  rate: number;
  temperature: number;
  vibration: number;
  power: number;
  health: number;
  oee: number;
  availability: number;
  performance: number;
  quality: number;
  /** Counters since the simulated day started. */
  goodToday: number;
  totalToday: number;
  downtimeToday: number;
  energyToday: number;
  lastMaintenance: number;
  /** Dyeing only: progress of the current illustrative batch (0..1). */
  batch: number | null;
  alarms: number;
}

export interface KpiSet {
  unit: string;
  rate: number;
  output: number;
  target: number;
  achievement: number;
  oee: number;
  availability: number;
  performance: number;
  quality: number;
  defectRate: number;
  downtimeMin: number;
  energyKwh: number;
  utilization: number;
  activeAlarms: number;
}

export interface AlarmDto {
  id: string;
  code: string;
  machineId: string | null;
  buildingId: string;
  departmentId: string;
  severity: Severity;
  description: string;
  status: AlarmStatus;
  simMinute: number;
  acknowledgedAt: number | null;
  resolvedAt: number | null;
}

export interface MaintenanceTaskDto {
  id: string;
  machineId: string;
  title: string;
  type: 'PREVENTIVE' | 'CORRECTIVE' | 'INSPECTION';
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  dueMinute: number;
  durationMin: number;
  autoStart: boolean;
  startedAt: number | null;
  completedAt: number | null;
  notes: string;
}

export interface MovementDto {
  id: string;
  warehouseId: string;
  itemId: string;
  direction: 'INBOUND' | 'OUTBOUND';
  quantity: number;
  slot: number;
  simMinute: number;
}

export interface DowntimeDto {
  id: string;
  machineId: string;
  category: string;
  reason: string;
  startMinute: number;
  endMinute: number | null;
}

export interface WarehouseLive {
  id: string;
  machineId: string;
  /** Item index per slot, -1 when empty. */
  slots: number[];
  total: number;
  occupied: number;
  queue: number;
  inboundToday: number;
  outboundToday: number;
  items: { id: string; quantity: number; pallets: number; inTransit: number }[];
  crane: {
    busy: boolean;
    slot: number;
    direction: 'INBOUND' | 'OUTBOUND' | null;
    itemId: string | null;
    /** 0..1 through the present movement. 1 when idle. */
    progress: number;
    /** Slot the movement began at, or null for the output station. */
    start: number | null;
    /** Counts movements, so that each can be told from the next. */
    move: number;
  };
  recent: MovementDto[];
}

export interface TrendPoint {
  t: number;
  /** Packed zippers per minute. */
  packed: number;
  /** Output rate per department id. */
  dept: Record<string, number>;
}

export interface LiveState {
  t: number;
  simTime: string;
  running: boolean;
  speed: number;
  machines: Record<string, MachineLive>;
  buffers: Record<string, number>;
  warehouses: WarehouseLive[];
  kpis: { site: KpiSet; buildings: Record<string, KpiSet>; departments: Record<string, KpiSet> };
  alarms: AlarmDto[];
  demand: { ratePerMin: number; backlog: number; shippedToday: number };
  scenario: { id: string; name: string; endsAt: number } | null;
  flow: FlowLive;
  /** Newest trend sample(s); the full history is sent in the first frame. */
  trend: TrendPoint[];
}

export type ServerMessage = { type: 'snapshot'; data: LiveState } | { type: 'tick'; data: LiveState };

export interface Insight {
  id: string;
  rule: string;
  title: string;
  severity: Severity;
  machineIds: string[];
  departmentId: string | null;
  evidence: string[];
  possibleCause: string;
  suggestion: string;
}

export interface ScenarioResultSide {
  packed: number;
  shipped: number;
  backlog: number;
  oee: number;
  availability: number;
  quality: number;
  downtimeMin: number;
  energyKwh: number;
  alarms: number;
  departments: Record<string, number>;
  series: { t: number; packed: number }[];
}

export interface ScenarioResult {
  id: string;
  scenarioId: string;
  params: Record<string, number | string>;
  horizonMin: number;
  startMinute: number;
  baseline: ScenarioResultSide;
  scenario: ScenarioResultSide;
}

export interface AnalyticsPoint {
  t: number;
  output: number;
  target: number;
  oee: number;
  availability: number;
  performance: number;
  quality: number;
  energy: number;
  defectRate: number;
}

export interface AnalyticsDto {
  scope: { type: string; id: string; name: string };
  rangeMin: number;
  kpis: KpiSet;
  series: AnalyticsPoint[];
  downtime: { category: string; minutes: number; events: number }[];
  statusCounts: Record<MachineStatus, number>;
  byDepartment: {
    id: string;
    name: string;
    unit: string;
    output: number;
    target: number;
    achievement: number;
  }[];
}

export interface RouteStream {
  name: string;
  steps: string[];
}

export interface ProductRouteDto {
  id: string;
  name: string;
  color: string;
  disclaimer: string;
  isCustom: boolean;
  /** Parallel streams that merge into `tail`. Steps are PROCESS_NODES ids. */
  streams: RouteStream[];
  tail: string[];
}

export interface MachineDetailDto {
  machine: MachineDef;
  live: MachineLive;
  production: { t: number; good: number; total: number; oee: number; energy: number }[];
  sensors: { t: number; temperature: number; vibration: number; power: number }[];
  alarms: AlarmDto[];
  maintenance: MaintenanceTaskDto[];
  states: { t: number; status: string; reason: string | null }[];
  downtime: DowntimeDto[];
}
