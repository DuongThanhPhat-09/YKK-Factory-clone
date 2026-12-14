import { itemMaterial } from './flow';
import { slotCount, type WarehouseDef, type WarehouseItemDef } from './process';
import { containersFor } from './vehicles';

/*
 * From stock to what stands in the racks. One storage location holds one pallet, a pallet holds `palletQty` of one
 * item, and that fills as many containers as it would on a vehicle (`PER_CONTAINER`). To change what is seen for a
 * quantity, change those two figures.
 */

/** Containers on a storage pallet: across the rack, along it, and on top of each other. */
export const PALLET_STACK = [2, 3, 2] as const;

/** Containers that a full pallet of an item carries. */
export const containersOnPallet = (item: WarehouseItemDef): number =>
  containersFor(itemMaterial(item), item.palletQty);

/** Pallets a store can ever hold: each item has a limit of its own, and together they may be fewer than the places. */
export const palletLimit = (w: WarehouseDef): number =>
  Math.min(
    slotCount(w),
    w.items.reduce((n, i) => n + i.maxPallets, 0),
  );

/** Containers in the racks, for the item in each place (its index in `w.items`, or -1 for an empty one). */
export const containersStored = (w: WarehouseDef, slots: readonly number[]): number =>
  slots.reduce((n, v) => (w.items[v] ? n + containersOnPallet(w.items[v]) : n), 0);
