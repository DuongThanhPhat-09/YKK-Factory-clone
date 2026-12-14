/** Conceptual transports between machines. They follow the fictional layout and are not real routes. */
import type { TransportMode } from './flow';
import {
  DOCKS,
  isDock,
  type Place,
  type PlacementMap,
  planRoute,
  type Point2,
  type Point3,
  type Route,
  standSpot,
  stopSpot,
  YARD,
} from './nav';
import { machineById } from './plant';
import { driveMinutes, HANDLING_MIN, VEHICLES, type VehicleType } from './vehicles';

/** Where a vehicle stops to collect from a machine or to deliver to one. DOCK and RECV are places in the yard. */
export function stopPlace(id: string, side: 'in' | 'out', places?: PlacementMap): Place {
  if (isDock(id)) return { floorId: YARD, x: DOCKS[id][0], z: DOCKS[id][2] };
  const [x, z] = stopSpot(id, side, places);
  return { floorId: machineById.get(id)!.floorId, x, z };
}

/** Floor-local point where material is handed over, in front of a machine. */
export const handover = (id: string, side: 'in' | 'out', places?: PlacementMap): Point2 =>
  standSpot(id, side === 'out' ? 0 : 1, places);

export function transportMode(from: string, to: string): TransportMode {
  if (isDock(to) || isDock(from)) return 'DOCK';
  const a = machineById.get(from)!;
  const b = machineById.get(to)!;
  return a.buildingId !== b.buildingId ? 'YARD' : a.floorId !== b.floorId ? 'LIFT' : 'CART';
}

/** Kind of vehicle that makes a movement. */
export const vehicleFor = (mode: TransportMode): VehicleType =>
  mode === 'YARD' ? 'TUGGER' : mode === 'DOCK' ? 'FORKLIFT' : 'CART';

/** The way a loaded vehicle takes. Throws a RouteError if there is none. */
export const transportRoute = (from: string, to: string, places?: PlacementMap): Route =>
  planRoute(stopPlace(from, 'out', places), stopPlace(to, 'in', places), places);

/** The same as one line in scene coordinates. Empty if there is no way. */
export function transportPath(
  from: string,
  to: string,
  places?: PlacementMap,
): { path: Point3[]; mode: TransportMode } {
  const mode = transportMode(from, to);
  try {
    const path = transportRoute(from, to, places).legs.flatMap((l) => l.path);
    return { mode, path: path.filter((p, i) => i === 0 || p.some((v, k) => v !== path[i - 1]![k])) };
  } catch {
    return { mode, path: [] };
  }
}

/** Minutes a lift takes between two floors, to get on or off it, and for its gate. */
export const LIFT_MIN = 0.32;
export const LIFT_BOARD_MIN = 0.15;
export const LIFT_DOOR_MIN = 0.03;
/** A whole ride, once the lift has come. */
export const LIFT_TOTAL_MIN = LIFT_MIN + 2 * (LIFT_BOARD_MIN + LIFT_DOOR_MIN);
/**
 * How a ride is drawn within that time (see liftPhases): the platform travels a little faster than an empty lift is
 * called, the vehicle turns round on the platform only once it has stopped and its gate is open, and what is left is
 * for driving on and off, at no more than the vehicle's own speed. The whole ride takes LIFT_TOTAL_MIN, as planned.
 */
export const LIFT_TRAVEL_MIN = 0.2;
export const LIFT_TURN_MIN = 0.05;
/** Minutes to reach speed, and to stop, driving on or off. */
export const LIFT_ACCEL_MIN = 0.015;

export const routeMinutes = (route: Route, type: VehicleType): number =>
  route.legs.reduce(
    (n, l) => n + (l.kind === 'lift' ? LIFT_TOTAL_MIN : driveMinutes(l.length, VEHICLES[type].speed)),
    0,
  );

const plans = new Map<string, { mode: TransportMode; minutes: number }>();
/** How a movement is made and how long it takes on the standard layout once a vehicle is there. */
export function transportPlan(from: string, to: string): { mode: TransportMode; minutes: number } {
  const key = `${from}>${to}`;
  let plan = plans.get(key);
  if (!plan) {
    const mode = transportMode(from, to);
    const min = 2 * HANDLING_MIN + routeMinutes(transportRoute(from, to), vehicleFor(mode));
    plan = { mode, minutes: Math.round(min * 4) / 4 };
    plans.set(key, plan);
  }
  return plan;
}
