import type { WarehouseDef, WarehouseLive } from '@twin/shared';
import { during } from '../machines/motion';
import { BASE, BAY, RACK_X, slotPosition } from './slots';

/** Height of the roller beds at the transfer stations: in at -x, out at +x. */
export const BED_Y = 0.8;
/** How far the forks raise a pallet to clear what it stands on. */
export const LIFT = 0.12;
