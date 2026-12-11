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