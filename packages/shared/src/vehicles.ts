/**
 * Transport vehicles and what they carry. Every size and capacity is fictional. A vehicle always has the size given
 * here: how much it carries shows in the number of containers on its deck, never in its scale.
 */
import type { MaterialType } from './flow';
import type { BuildingId } from './types';

export const VEHICLE_TYPE_IDS = ['CART', 'TUGGER', 'FORKLIFT'] as const;
export type VehicleType = (typeof VEHICLE_TYPE_IDS)[number];
