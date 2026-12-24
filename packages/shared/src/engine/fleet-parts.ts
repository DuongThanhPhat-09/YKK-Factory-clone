/** What the fleet is built from: its rules, its first state and the small sums. How it moves is in fleet.ts. */
import {
  capacityOf,
  containersFor,
  FLEET,
  fleetById,
  floorHeightOf,
  LIFTS,
  type Place,
  placeAt,
  type Point3,
  type RouteOptions,
  splitLoad,
  toWorld,
  vehicleFor,
  DOOR_WIDTH,
  type DoorZone,
  DOORS,
  DOORWAY_R,
} from '../index';
import type { DoorRt, Goal, LiftRt, StepRt, TransportRt, TripRt, VehicleRt } from './state';
import { type Area, touches } from './traffic';

/** Positions are sampled this many times per engine step. */
export const SUBSTEPS = 8;
/** Radians per minute when turning on the spot. */
export const PIVOT = 16;
/** Minutes between one vehicle leaving a place and the next one getting there, at least twice this. */
export const GAP = 0.02;
/** Air on either side of a vehicle. */
export const PAD = 0.05;
/** Air in front and behind, beyond that. */
export const LONG = 0;
/** Radians up to which a turn on the spot is looked at as a small one. */
export const SMALL_TURN = 0.35;
/** Minutes a vehicle stays where it unloaded, in case there is something else to do. */
export const DWELL_MIN = 0.05;
/** Minutes it stays at a time when its destination is full. */
export const STAY_MIN = 0.5;
/** Places further on, before a door that went out of service, where a vehicle tries to stop. */
export const LATER_TRIES = 8;
/** Vehicles that get free within so many minutes are given the next load already. */
export const SOON_MIN = 2;
/** Metres of empty driving worth a minute that a load has been waiting, and worth a machine that stands still for it. */
export const AGE_M = 2.5;
export const URGENT_M = 40;
/** Minutes of waiting after which a better timetable is looked for. */
export const HURRY_MIN = 0.25;
export const HURRY_TRIES = 1;
/** Minutes stuck before a vehicle moves a little way straight on, and how far it tries. */
export const NUDGE_MIN = 3;
export const NUDGE_M = [3.5, 2.5, 1.5];
/** Minutes before a vehicle that has no time to collect something is asked again. */
export const RETRY_MIN = 1;
/** Minutes of delay for which another way is looked for, and of standing after which that is reported. */
export const DETOUR_MIN = 1.5;
export const JAM_MIN = 10;
/** Vehicles that make way for one person at a time, and minutes that this may hold up each. */
export const WAY_FOR = 3;
export const WAY_MIN = 1;
/** Minutes over which lift use and congestion are averaged. */
export const WINDOW_MIN = 20;

/** Doorways, as areas of the ground floor: the opening in the wall. Whoever holds one is passing through it. */
export const DOORWAYS: Area[] = DOORS.map((d) =>
  d.side === 'south'
    ? { level: 1, x0: d.x - DOOR_WIDTH / 2, z0: d.z, x1: d.x + DOOR_WIDTH / 2, z1: d.z, r: DOORWAY_R }
    : { level: 1, x0: d.x, z0: d.z - DOOR_WIDTH / 2, x1: d.x, z1: d.z + DOOR_WIDTH / 2, r: DOORWAY_R },
);
/** The doorways an area of the floor reaches into, as bits. */
export function doorsIn(a: Area): number {
  if (a.level !== 1) return 0;
  let bits = 0;
  for (let i = 0; i < DOORWAYS.length; i++) {
    const w = DOORWAYS[i]!;
    const r = w.r + a.r;
    if (Math.max(a.x0, a.x1) < w.x0 - r || Math.min(a.x0, a.x1) > w.x1 + r) continue;
    if (Math.max(a.z0, a.z1) < w.z0 - r || Math.min(a.z0, a.z1) > w.z1 + r) continue;
    if (touches(w, a)) bits |= 1 << i;
  }
  return bits;
}

export const newDoors = (): DoorRt[] =>
  DOORS.map((d) => ({ id: d.id, open: 0, state: 'CLOSED', fault: null, vehicle: null, passes: [] }));

/** A vehicle going through a door, according to its timetable. */
export interface Crossing {
  door: number;
  /** When it is detected and the door asked to open, when it reaches the doorway and when it has left it. */
  sense: number;
  enter: number;
  leave: number;
  /** When it is DOOR_SENSE_M past the doorway, out of reach of the sensors on the other side. */
  gone: number;
  /** Metres along its way of the last point before the doorway. */
  clear: number;
}

export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const zoneOf = (c: Crossing, v: string): DoorZone => ({
  v,
  sense: round4(c.sense),
  enter: round4(c.enter),
  leave: round4(c.leave),
  gone: round4(c.gone),
});
export const round4 = (n: number) => Math.round(n * 10000) / 10000;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const ease = (u: number) => u * u * (3 - 2 * u);
export const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
export const placeNow = (v: VehicleRt) => placeAt(v.pos);
export const levelOf = (y: number) => (y > 4 ? 2 : 1);
export const bay = (id: string): Place => {
  const { floorId, x, z } = fleetById.get(id)!;
  return { floorId, x, z };
};

export const newFleet = (): VehicleRt[] =>
  FLEET.map((f) => ({
    id: f.id,
    pos: toWorld(f),
    heading: -Math.PI / 2,
    speed: 0,
    steps: [],
    trip: null,
    status: 'IDLE',
    note: null,
    waited: 0,
  }));

export const newLifts = (): LiftRt[] =>
  LIFTS.map((l) => ({
    buildingId: l.buildingId,
    y: floorHeightOf(`${l.buildingId}-1`),
    vehicle: null,
    phase: 'IDLE',
    use: 0,
  }));

/** Splits a batch into loads that fit the vehicle. */
export const newTrips = (
  tr: Pick<TransportRt, 'mode'>,
  mat: Parameters<typeof containersFor>[0],
  qty: number,
) =>
  splitLoad(Math.max(1, containersFor(mat, qty)), capacityOf(vehicleFor(tr.mode))).map((n): TripRt => ({
    n,
    vehicle: null,
    state: 'WAITING',
  }));

/** What the timetable needs to know about a vehicle. */
export interface Body {
  i: number;
  half: number;
  axle: number;
  /** Half the width, with some air. */
  r: number;
  /** Radius it needs to turn on the spot. */
  turn: number;
  top: number;
  ramp: number;
}

/** Where a vehicle can start something new: what it does until then, and when and where it is then. */
export interface Start {
  steps: StepRt[];
  time: number;
  at: Point3;
  heading: number;
  /** It need not stop there. */
  rolling?: boolean;
}

export type Task =
  | { kind: 'go'; to: Place; goal: Goal }
  | { kind: 'work'; what: 'LOAD' | 'UNLOAD'; tr: string; goal: Goal }
  | { kind: 'stay'; min: number; goal: Goal };

/** A vehicle that could take a load, and from where. */
export interface Candidate {
  v: VehicleRt;
  start: Start;
  floorId: string;
}

export type Round = NonNullable<RouteOptions['avoid']>[number];
export type WorkRt = Extract<StepRt, { kind: 'work' }>;

export interface Ride {
  v: VehicleRt;
  step: Extract<StepRt, { kind: 'lift' }>;
}
