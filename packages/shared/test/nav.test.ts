import { describe, expect, it } from 'vitest';
import {
  bufferUsers,
  BUILDINGS,
  capacityOf,
  cargoSpot,
  checkPath,
  checkPoint,
  CONTAINER,
  containersFor,
  DECK_Y,
  doorById,
  DOORS,
  driveDistance,
  driveMinutes,
  FLEET,
  floorHeightOf,
  groundY,
  LANE_Z,
  MACHINES,
  OUTWARD,
  pathLength,
  PER_CONTAINER,
  planRoute,
  pointAlong,
  RAMP_LENGTH,
  RouteError,
  splitAtReversals,
  splitLoad,
  STAGES,
  stopPlace,
  stopSpot,
  toWorld,
  transportMode,
  transportPath,
  transportRoute,
  VEHICLE_TYPE_IDS,
  VEHICLES,
  WAREHOUSES,
} from '../src';

/** Every pair of places between which material moves. */
const pairs = [
  ...new Map(
    [
      ...STAGES.flatMap((s) =>
        MACHINES.filter((m) => m.stageId === s.id).flatMap((m) =>
          s.recipes.flatMap((r) => bufferUsers.get(r.output)!.map((to) => [m.id, to] as const)),
        ),
      ),
      ...WAREHOUSES.flatMap((w) =>
        w.items.flatMap((i) =>
          i.sink.kind === 'buffer'
            ? bufferUsers.get(i.sink.buffer)!.map((to) => [w.machineId, to] as const)
            : [[w.machineId, 'DOCK'] as const],
        ),
      ),
    ].map((p) => [p.join('>'), p]),
  ).values(),
];
