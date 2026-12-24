/**
 * Transport vehicles and what they carry. Every size and capacity is fictional. A vehicle always has the size given
 * here: how much it carries shows in the number of containers on its deck, never in its scale.
 */
import type { MaterialType } from './flow';
import type { BuildingId } from './types';

export const VEHICLE_TYPE_IDS = ['CART', 'TUGGER', 'FORKLIFT'] as const;
export type VehicleType = (typeof VEHICLE_TYPE_IDS)[number];

/** BLOCKED: it cannot go on until somebody changes something. WAITING: it goes on by itself. */
export type VehicleStatus = 'IDLE' | 'LOADING' | 'MOVING' | 'UNLOADING' | 'WAITING' | 'BLOCKED';

export interface VehicleSpec {
  label: string;
  /** Along the direction of travel, across it, and up, in metres. */
  size: readonly [length: number, width: number, height: number];
  /** Where containers stand: top of the deck and its middle along the vehicle. */
  deck: { y: number; x: number; length: number; width: number };
  /** Containers along, across and on top of each other. */
  slots: readonly [along: number, across: number, up: number];
  /** Metres per simulated minute. Chosen so that movements can be followed on screen. */
  speed: number;
}

/** Height of the deck of every vehicle, and of the stands it loads from, so that containers only slide sideways. */
export const DECK_Y = 0.34;

export const VEHICLES: Record<VehicleType, VehicleSpec> = {
  CART: {
    label: 'Cart',
    size: [1.3, 0.94, 0.34],
    deck: { y: DECK_Y, x: 0, length: 1.2, width: 0.9 },
    slots: [2, 2, 2],
    speed: 26,
  },
  TUGGER: {
    label: 'Yard shuttle',
    size: [2.3, 0.98, 1.1],
    deck: { y: DECK_Y, x: -0.2, length: 1.8, width: 0.92 },
    slots: [3, 2, 2],
    speed: 40,
  },
  FORKLIFT: {
    label: 'Forklift',
    size: [2.7, 1.1, 2.15],
    deck: { y: DECK_Y, x: 0.72, length: 1.2, width: 0.9 },
    slots: [2, 2, 3],
    speed: 22,
  },
};

export const capacityOf = (type: VehicleType): number => VEHICLES[type].slots.reduce((a, b) => a * b, 1);

/** A standard container. It is the unit of load of every vehicle, whatever is inside. */
export const CONTAINER = { length: 0.54, width: 0.4, height: 0.34 } as const;

/** Quantity of one material in a full container, in the unit of the material. */
export const PER_CONTAINER: Record<MaterialType, number> = {
  YARN: 8,
  WOVEN_TAPE: 100,
  DYED_TAPE: 100,
  PLASTIC_MATERIAL: 3,
  COIL_ELEMENTS: 15,
  PLASTIC_ELEMENTS: 15,
  METAL_MATERIAL: 5,
  METAL_ELEMENTS: 13,
  SLIDER_COMPONENTS: 250,
  SLIDER: 250,
  ZIPPER_CHAIN: 30,
  ASSEMBLED_ZIPPER: 100,
  INSPECTED_ZIPPER: 100,
  PACKAGED_ZIPPER: 100,
};

/** Containers needed for a quantity. The last one may be part full. */
export const containersFor = (material: MaterialType, qty: number): number =>
  qty <= 1e-9 ? 0 : Math.ceil(qty / PER_CONTAINER[material] - 1e-9);

/** Splits a load that is too big for one vehicle. Every trip but the last is full. */
export function splitLoad(containers: number, capacity: number): number[] {
  if (!(capacity > 0)) throw new Error('A vehicle needs some capacity');
  const trips: number[] = [];
  for (let left = Math.max(0, Math.ceil(containers)); left > 0; left -= capacity)
    trips.push(Math.min(left, capacity));
  return trips;
}

/** Bottom centre of container `i` in a stack, relative to the middle of the surface it stands on. */
export function stackSpot(i: number, [nx, nz]: readonly [number, number, number]): [number, number, number] {
  const layer = Math.floor(i / (nx * nz));
  const k = i % (nx * nz);
  return [
    (Math.floor(k / nz) - (nx - 1) / 2) * (CONTAINER.length + 0.03),
    layer * CONTAINER.height,
    ((k % nz) - (nz - 1) / 2) * (CONTAINER.width + 0.03),
  ];
}

/** Bottom centre of container `i` on a vehicle, in the vehicle's own axes: x forward, y up from the floor. */
export function cargoSpot(type: VehicleType, i: number): [number, number, number] {
  const { deck, slots } = VEHICLES[type];
  const [x, y, z] = stackSpot(i, slots);
  return [deck.x + x, deck.y + y, z];
}

export interface FleetEntry {
  id: string;
  type: VehicleType;
  buildingId: BuildingId;
  floorId: string;
  /** Parking bay, floor-local. */
  x: number;
  z: number;
}

const PREFIX: Record<VehicleType, string> = { CART: 'CART', TUGGER: 'SHTL', FORKLIFT: 'FORK' };

/** Width of a parking bay. */
export const BAY_PITCH = { CART: 1.9, OTHER: 2.4 } as const;

const numbers: Record<string, number> = {};
/** A row of parking bays. */
const bays = (
  floorId: string,
  z: number,
  x0: number,
  list: [type: VehicleType, count: number][],
): FleetEntry[] => {
  const out: FleetEntry[] = [];
  let x = x0;
  for (const [type, count] of list)
    for (let i = 0; i < count; i++) {
      const pitch = type === 'CART' ? BAY_PITCH.CART : BAY_PITCH.OTHER;
      out.push({
        id: `${PREFIX[type]}-${floorId}-${(numbers[type + floorId] = (numbers[type + floorId] ?? 0) + 1)}`,
        type,
        buildingId: floorId.slice(0, 2) as BuildingId,
        floorId,
        x: x + pitch / 2,
        z,
      });
      x += pitch;
    }
  return out;
};

/** The fleet and where each vehicle parks. Fictional. */
export const FLEET: FleetEntry[] = [
  ...bays('F1-1', 17.2, -16, [
    ['CART', 8],
    ['TUGGER', 3],
  ]),
  ...bays('F1-1', 17.2, 16.5, [['FORKLIFT', 2]]),
  ...bays('F2-1', 17.2, -17.4, [
    ['CART', 6],
    ['TUGGER', 6],
  ]),
  ...bays('F2-2', 17.2, -15, [['CART', 11]]),
  ...bays('F3-1', 18.2, -27, [
    ['CART', 8],
    ['TUGGER', 2],
  ]),
  ...bays('F3-1', 18.2, 4, [
    ['FORKLIFT', 2],
    ['CART', 3],
    ['TUGGER', 3],
  ]),
  ...bays('F3-2', 18.2, -18, [['CART', 8]]),
];
export const fleetById: ReadonlyMap<string, FleetEntry> = new Map(FLEET.map((v) => [v.id, v]));

/** Minutes to move a load between a vehicle and a stand. */
export const HANDLING_MIN = 0.15;
/** Minutes a vehicle takes to reach its normal speed, and to stop. */
export const ACCEL_MIN = 0.2;

/** Minutes for a stretch that starts and ends at rest. */
export function driveMinutes(length: number, speed: number): number {
  // Too short to reach full speed: accelerate half way, brake the other half.
  return length < speed * ACCEL_MIN
    ? 2 * Math.sqrt((Math.max(0, length) * ACCEL_MIN) / speed)
    : length / speed + ACCEL_MIN;
}

/** Distance covered `t` minutes into such a stretch. */
export function driveDistance(length: number, speed: number, t: number): number {
  const total = driveMinutes(length, speed);
  if (t <= 0) return 0;
  if (t >= total) return length;
  const ramp = Math.min(ACCEL_MIN, total / 2);
  const start = (u: number) => ((speed / ACCEL_MIN) * u * u) / 2;
  if (t <= ramp) return start(t);
  if (t >= total - ramp) return length - start(total - t);
  return start(ramp) + (t - ramp) * speed;
}
