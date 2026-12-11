/**
 * Where the moving parts of each kind of door are, for how far it has travelled (0 closed .. 1 open). Pure functions of
 * the rest pose and the travel: nothing accumulates from frame to frame, so a door is drawn the same however it got
 * there, paused, sped up or reconnected. All in the door's own frame (see DOOR_ROTATION): x out of the building, y up
 * from the floor, z along the wall.
 */
import { DOOR_LEAF_PLANE, SECTIONAL_OVERTRAVEL, SLIDE_LEAF, SLIDE_OVERLAP, SLIDE_TRAVEL } from '@twin/shared';

/** Plane the leaves run in. */
export const FACE = DOOR_LEAF_PLANE;

/** Middle of a sliding leaf along the wall: `side` -1 or 1. Closed, the two overlap a little in the middle. */
export const slidingLeafAt = (side: -1 | 1, travel: number): number =>
  side * (SLIDE_LEAF / 2 - SLIDE_OVERLAP + travel * SLIDE_TRAVEL);

export interface Pose2 {
  /** Out of the building, and up from the floor, of the bottom edge of the part. */
  x: number;
  y: number;
  /** Turn about the wall's axis, inwards from upright. */
  tilt: number;
}

// ----------------------------------------------------------------- rolling shutter

/** Height of one slat of a rolling shutter. */
export const SLAT = 0.2;
/** The drum the curtain winds onto, inside the housing over the opening: how far above the top of the opening the
 * curtain meets it, its radius empty, and how much the radius grows with each turn (a slat's thickness). */
export const DRUM_RISE = 0.3;
export const DRUM_R = 0.12;