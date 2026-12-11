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
