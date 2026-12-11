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
