import { type Knot, lengthOf, newSpot, type Point3, pose, type Spot } from '@twin/shared';

export {
  along,
  distanceAt,
  type Knot,
  lengthOf,
  newSpot,
  pose,
  smoothDistance,
  type Spot,
  stretch,
} from '@twin/shared';

/** Floor held by a vehicle for a while: everything within `r` of a stretch. */
export interface Slot {
  level: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  r: number;
  from: number;
  to: number;
}

export const EVER = 1e9;
/** Size of the squares in which areas are looked up. An area is noted in every square it reaches into. */
const CELL = 2.5;
/** The squares lie in rows of so many, that begin at -NZ / 2. */
const NX = 100;
const NZ = 40;
const key = (level: number, ix: number, iz: number) => ((level - 1) * NX + ix + NX / 2) * NZ + iz + NZ / 2;

interface Held extends Slot {
  v: number;
  /** Squares it is noted in. */
  cells: number[];
  /** Last query that came across it. */
  seen: number;
  /** Bounding box. */
  bx0: number;
  bz0: number;
  bx1: number;
  bz1: number;
}
