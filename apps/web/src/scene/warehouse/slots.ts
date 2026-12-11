import type { WarehouseDef } from '@twin/shared';

export const BAY = 2;
export const LEVEL = 1.25;
export const RACK_X = 2.35;
export const RACK_D = 1.5;
export const BASE = 0.35;

/** Slot index -> rack side, bay and level. Must stay a bijection over slotCount(). */
export function slotPosition(w: WarehouseDef, i: number): { side: -1 | 1; x: number; y: number; z: number } {
  const side = i % 2 === 0 ? -1 : 1;
  const bay = Math.floor(i / 2) % w.bays;
  const level = Math.floor(i / (2 * w.bays));
  return { side, x: side * RACK_X, y: BASE + level * LEVEL, z: (bay - (w.bays - 1) / 2) * BAY };
}
