/**
 * How the automatic doors are built and how far they let a vehicle through. The server decides who may pass with these
 * numbers and the web app draws the leaves with them, so that what is drawn is the opening the simulation allows.
 * Conceptual doors: no particular product, no real equipment.
 *
 * Every door has its own frame, the same for all of them:
 * - origin in the middle of the doorway, in the plane of the wall, at floor level (FLOOR_Y);
 * - +x out of the building (OUTWARD of its side), +z along the wall, +y up.
 * DOOR_ROTATION turns that frame into the scene: a rotation about y, nothing else.
 */
import { CONTAINER, DECK_Y, VEHICLES, type VehicleType } from './vehicles';
import { DOOR_HEIGHT, DOOR_WIDTH, type DoorDef, DOORS, FLOOR_Y, OUTWARD } from './nav';
import type { BuildingId } from './types';
import { smoothStep } from './motion';

/** Rotation about y from a door's own frame to the scene. Checked by test: local +x lands on OUTWARD. */
export const DOOR_ROTATION: Record<DoorDef['side'], number> = { east: 0, west: Math.PI, south: -Math.PI / 2 };

/** A point given in a door's own frame, in the scene. */
export function doorToScene(d: DoorDef, out: number, y: number, along: number): [number, number, number] {
  const [ox, oz] = OUTWARD[d.side];
  // Along the wall: +z of the frame, which is OUTWARD turned a quarter to the left about y.
  const [ax, az] = [-oz, ox];
  return [d.x + ox * out + ax * along, FLOOR_Y + y, d.z + oz * out + az * along];
}

/** Half the depth of the doorway that the traffic coordinator reserves, either side of the wall plane. */
export const DOORWAY_R = 0.25;
/** Where the leaves run, metres out of the wall plane: just inside it, within the reserved doorway. */
export const DOOR_LEAF_PLANE = -0.14;
export const DOOR_LEAF_THICKNESS = 0.06;
/** Middle of each jamb, out from the middle of the opening. */
export const DOOR_JAMB = DOOR_WIDTH / 2 + 0.12;
/** The hole in the wall: to the middle of each jamb, and up to the middle of the lintel. */
export const DOOR_HOLE_HALF = DOOR_JAMB;
export const DOOR_HOLE_TOP = DOOR_HEIGHT + 0.16;

/** Sliding door: how far each of the two leaves travels, and by how much they overlap when closed. */
export const SLIDE_TRAVEL = DOOR_WIDTH / 2 + 0.06;
export const SLIDE_OVERLAP = 0.02;
/** Width of one sliding leaf. */
export const SLIDE_LEAF = DOOR_WIDTH / 2 + 0.08;
/** Sectional door: how far beyond the top of the opening the bottom section is lifted when fully open. */
export const SECTIONAL_OVERTRAVEL = 0.35;

/** How far the leaves have moved, 0..1, for how far the door is open: they speed up and slow down. */
export const doorTravel = (open: number) => smoothStep(Math.min(1, Math.max(0, open)));

export interface Clearance {
  width: number;
  height: number;
}

/** The free opening that the leaves leave, in metres, for how far the door is open. */
export function doorClearance(d: DoorDef, open: number): Clearance {
  const t = doorTravel(open);
  if (d.kind === 'SLIDING')
    // Each leaf clears the middle by its travel, less the overlap of the closed leaves.
    return {
      width: Math.min(DOOR_WIDTH, 2 * Math.max(0, t * SLIDE_TRAVEL - SLIDE_OVERLAP)),
      height: d.height,
    };
  if (d.kind === 'ROLLING') return { width: DOOR_WIDTH, height: t * d.height };
  return { width: DOOR_WIDTH, height: Math.min(d.height, t * (d.height + SECTIONAL_OVERTRAVEL)) };
}

/** Free space a vehicle wants either side of it, and over it, to go through a doorway. */
export const DOOR_MARGIN = { side: 0.2, top: 0.25 } as const;

/** Opening a vehicle needs, with its load stacked as high as it goes and the margins. */
export function clearanceFor(type: VehicleType): Clearance {
  const spec = VEHICLES[type];
  const loaded = DECK_Y + spec.slots[2] * CONTAINER.height;
  return {
    width: spec.size[1] + 2 * DOOR_MARGIN.side,
    height: Math.max(spec.size[2], loaded) + DOOR_MARGIN.top,
  };
}

/** Whether a door open this far leaves room for a vehicle of this type. */
export function clears(d: DoorDef, open: number, type: VehicleType): boolean {
  const have = doorClearance(d, open);
  const need = clearanceFor(type);
  return have.width >= need.width && have.height >= need.height;
}

/**
 * Simulated door faults, and what the leaves do then. Whatever the fault, nobody new is let through until it is
 * recovered: vehicles stop short and wait, or go another way. A vehicle that is in the doorway, or too close to stop,
 * goes through if the opening clears it. If it does not, the safety interlock opens the door for that vehicle first,
 * and only then do the leaves hold (see the fleet). Conceptual: set from the door card, nothing reaches a real door.
 */
export type DoorFault = 'MOTOR_FAILURE' | 'SENSOR_FAILURE' | 'DOOR_JAMMED' | 'POWER_FAILURE';
export const DOOR_FAULTS: Record<
  DoorFault,
  {
    label: string;
    /** STOP: the leaves stay where they are. OPEN: they go to fully open and stay there (fail safe). */
    leaves: 'STOP' | 'OPEN';
    note: string;
  }
> = {
  MOTOR_FAILURE: {
    label: 'Motor failure',
    leaves: 'STOP',
    note: 'The drive stops; the brake holds the leaves.',
  },
  POWER_FAILURE: {
    label: 'Power failure',
    leaves: 'STOP',
    note: 'No power: the leaves stay where they are.',
  },
  DOOR_JAMMED: { label: 'Door jammed', leaves: 'STOP', note: 'A leaf is stuck where it is.' },
  SENSOR_FAILURE: {
    label: 'Sensor failure',
    leaves: 'OPEN',
    note: 'Fail safe: it opens fully and stays open, as it cannot tell whether the doorway is clear.',
  },
};
export const DOOR_FAULT_IDS = Object.keys(DOOR_FAULTS) as DoorFault[];

/** Sides of a building, as its walls face. */
export type WallSide = 'north' | 'south' | 'east' | 'west';

/** A hole for a door in a wall: where its middle is along the wall, in scene coordinates, how wide and how high. */
export interface Hole {
  door: string;
  /** Scene x for a north or south wall, scene z for an east or west one. */
  at: number;
  half: number;
  /** Top of the hole above the floor of the storey. */
  top: number;
}

/** Holes in one wall of a building, on one storey. Doors are on the ground floor only. */
export function holesIn(buildingId: BuildingId, level: number, side: WallSide): Hole[] {
  if (level !== 1) return [];
  return DOORS.filter((d) => d.buildingId === buildingId && d.side === side).map((d) => ({
    door: d.id,
    at: d.side === 'south' ? d.x : d.z,
    half: DOOR_HOLE_HALF,
    top: DOOR_HOLE_TOP,
  }));
}
