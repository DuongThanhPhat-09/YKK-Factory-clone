import {
  CONTAINER,
  containersOnPallet,
  itemMaterial,
  type MaterialType,
  PALLET_STACK,
  stackSpot,
  type WarehouseItemDef,
} from '@twin/shared';
import { Builder, type Part, range, type V3 } from '../kit';

const { length: L, width: W, height: H } = CONTAINER;

/** Height of a pallet: containers stand on top of it. */
export const PALLET_H = 0.12;
/** Outside measures of a pallet, across the rack and along it. */
export const PALLET = { x: 1.25, z: 1.4 } as const;

/** Where container `i` stands on a pallet, from the middle of the pallet's underside. */
export const onPallet = (i: number): V3 => {
  const [x, y, z] = stackSpot(i, PALLET_STACK);
  return [x, PALLET_H + y, z];
};

/** Pallet open toward the aisle: the runners lie along x. Stands on y = 0. */
export function pallet(b: Builder): void {
  for (const x of [-0.54, -0.27, 0, 0.27, 0.54])
    b.box('wood', '#9a7850', [0.17, 0.03, PALLET.z], [x, 0.105, 0]);
  for (const z of [-0.6, 0, 0.6]) b.box('wood', '#80623f', [PALLET.x, 0.09, 0.1], [0, 0.045, z]);
}

const crate = (b: Builder, color: string, h: number = H) => {
  const [l, w] = [L - 0.01, W - 0.01];
  b.box('plastic', color, [l, 0.02, w], [0, 0.01, 0]);
  for (const s of [-1, 1]) {
    b.box('plastic', color, [l, h, 0.02], [0, h / 2, s * (w / 2 - 0.01)]);
    b.box('plastic', color, [0.02, h, w], [s * (l / 2 - 0.01), h / 2, 0]);
  }
};
/** A low crate whose corner posts carry the one above. */
const tray = (b: Builder, color: string) => {
  crate(b, color, 0.18);
  b.fine(() => {
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        b.box('dark', '#39424d', [0.03, H, 0.03], [x * (L / 2 - 0.02), H / 2, z * (W / 2 - 0.02)]);
  });
};
const rolls = (b: Builder, color: string, flange?: string) => {
  for (const x of [-0.125, 0.125]) {
    b.cyl('fabric', color, flange ? 0.108 : 0.122, 0.28, [x, 0.19, 0], 'z', 12);
    if (flange)
      b.fine(() => {
        for (const z of [-0.14, 0.14]) b.cyl('metal', flange, 0.124, 0.014, [x, 0.19, z], 'z', 12);
      });
  }
};

/**
 * One container as it stands in the racks: the same kinds and sizes as on the vehicles (see flow/goods.ts) in fewer
 * triangles, with the goods in the colour the item has in the stock lists.
 */
function container(b: Builder, material: MaterialType, color: string): void {
  switch (material) {
    case 'PACKAGED_ZIPPER':
      b.box('cardboard', '#b78f5d', [L - 0.01, H - 0.004, W - 0.01], [0, H / 2, 0]);
      b.box('fabric', color, [L - 0.006, H, 0.09], [0, H / 2, 0]);
      b.fine(() => {
        for (const s of [-1, 1])
          b.box('paint', '#eef2f5', [0.004, 0.1, 0.1], [(s * L) / 2 - s * 0.002, 0.2, 0.12]);
      });
      return;
    case 'DYED_TAPE':
    case 'WOVEN_TAPE':
      tray(b, '#4d5b6b');
      rolls(b, color);
      return;
    case 'ZIPPER_CHAIN':
      tray(b, '#39424d');
      rolls(b, color, '#c5ced7');
      return;
    case 'YARN':
      tray(b, '#8d99a8');
      for (const i of range(6))
        b.cone('fabric', color, 0.05, 0.072, 0.24, [-0.165 + (i % 3) * 0.165, 0.15, i < 3 ? -0.09 : 0.09], 8);
      return;
    case 'METAL_MATERIAL':
      tray(b, '#6b5a45');
      b.cyl('metal', color, 0.165, 0.24, [0, 0.15, 0], 'y', 14);
      b.cyl('dark', '#20262e', 0.06, 0.25, [0, 0.15, 0], 'y', 8);
      return;
    case 'SLIDER':
      crate(b, '#2f5f8f');
      b.box('metal', color, [L - 0.06, 0.03, W - 0.06], [0, H - 0.09, 0]);
      b.fine(() => {
        for (const i of range(5))
          b.box(
            'metal',
            color,
            [0.07, 0.04, 0.09],
            [-0.18 + i * 0.09, H - 0.065, i % 2 ? 0.07 : -0.07],
            [0, i, 0],
          );
      });
      return;
    default:
      crate(b, '#7fa3bd');
      b.box('fabric', color, [L - 0.05, 0.03, W - 0.05], [0, H - 0.05, 0]);
  }
}

/** What can be told of a container from some metres away: its size, its colours and whether it is open. */
function plainContainer(b: Builder, material: MaterialType, color: string): void {
  const solid = (c: string, h: number) => b.box('paint', c, [L - 0.01, h, W - 0.01], [0, h / 2, 0]);
  switch (material) {
    case 'PACKAGED_ZIPPER':
      solid('#b78f5d', H);
      b.box('fabric', color, [L - 0.006, H + 0.002, 0.09], [0, H / 2, 0]);
      return;
    case 'DYED_TAPE':
    case 'WOVEN_TAPE':
    case 'ZIPPER_CHAIN':
      solid(material === 'ZIPPER_CHAIN' ? '#39424d' : '#4d5b6b', 0.18);
      for (const x of [-0.125, 0.125]) b.box('fabric', color, [0.19, 0.12, 0.28], [x, 0.24, 0]);
      return;
    case 'YARN':
      solid('#8d99a8', 0.18);
      b.box('fabric', color, [0.42, 0.09, 0.26], [0, 0.22, 0]);
      return;
    case 'METAL_MATERIAL':
      solid('#6b5a45', 0.18);
      b.box('metal', color, [0.28, 0.09, 0.28], [0, 0.22, 0]);
      return;
    case 'SLIDER':
      solid('#2f5f8f', H - 0.02);
      b.box('metal', color, [L - 0.06, 0.02, W - 0.06], [0, H - 0.015, 0]);
      return;
    default:
      solid('#7fa3bd', H - 0.02);
      b.box('fabric', color, [L - 0.05, 0.02, W - 0.05], [0, H - 0.015, 0]);
  }
}

/**
 * A pallet as it is stored: as many containers as its quantity fills, at their natural size. Stands on y = 0. `plain`
 * is for a distance, and holds the same containers in the same places.
 */
export function unitLoad(item: WarehouseItemDef, plain = false): Part[] {
  const b = new Builder();
  if (plain) b.box('fabric', '#8d6d47', [PALLET.x, PALLET_H, PALLET.z], [0, PALLET_H / 2, 0]);
  else pallet(b);
  const material = itemMaterial(item);
  for (const i of range(containersOnPallet(item)))
    b.placed(onPallet(i), 0, (c) => (plain ? plainContainer : container)(c, material, item.color));
  return b.build();
}
