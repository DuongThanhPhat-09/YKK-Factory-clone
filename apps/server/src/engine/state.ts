import type {
  AlarmDto,
  BatchStatus,
  BuildingId,
  DowntimeDto,
  FaultMode,
  FlowEventDto,
  FlowSample,
  DoorState,
  LiftPhase,
  MachineStatus,
  MaintenanceTaskDto,
  MaterialType,
  MovementDto,
  PlacementMap,
  Point3,
  ProductId,
  VehicleStatus,
  QualityDto,
  TransportMode,
  TrendPoint,
} from '@twin/shared';

/** Minutes of simulated time per engine step. */
export const TICK_MIN = 0.25;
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
