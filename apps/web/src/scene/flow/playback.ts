import {
  cargoAt,
  type DoorLive,
  type DoorState,
  type FlowLive,
  type MaterialType,
  newSpot,
  type ProductId,
  vehicleAt,
  type VehicleLive,
} from '@twin/shared';

/** Messages come twice a second, each with what happened in that time. */
export const MESSAGE_S = 0.5;
/** Seconds by which the picture stays behind the latest message, on average, so that it never runs out. */
const BEHIND_S = 0.45;
/**
 * How much faster or slower than the simulation it may play, to keep that distance. Never more than a little faster:
 * a vehicle is never shown going much faster than it does.
 */
export const FASTEST = 1.05;
const SLOWEST = 0.9;
/** A vehicle that is further than this from where it was at the end of the message before has not driven there. */
const JUMP = 0.3;
