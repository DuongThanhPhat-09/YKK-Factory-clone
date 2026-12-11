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
