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
