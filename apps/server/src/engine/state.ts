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
