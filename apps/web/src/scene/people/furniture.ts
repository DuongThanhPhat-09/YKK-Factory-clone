import {
  BENCH,
  FURNITURE,
  type Furniture,
  furnitureSize,
  PACKING_AHEAD,
  type Store,
  STORES,
  TABLE,
} from '@twin/shared';
import { shelf } from '../environment/props';
import { Builder, type Part, range } from '../kit';
import { CARTON, TRAY } from './acts';
import { BAG, BOX } from './rig';

/** In the frame of a piece of furniture +x is the side people stand on, and y = 0 the floor. */
function table(b: Builder): void {
  const { width, depth, height } = TABLE;
  b.body('#aab4be', [depth, 0.035, width], [0, height - 0.018, 0], 0.01, 'metal');
  b.box('metal', '#8e99a6', [depth - 0.08, 0.02, width - 0.08], [0, 0.26, 0]);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      b.box(
        'paint',
        '#566270',
        [0.035, height - 0.03, 0.035],
        [x * (depth / 2 - 0.04), (height - 0.03) / 2, z * (width / 2 - 0.04)],
      );
  b.fine(() => b.box('paint', '#2f6db0', [0.26, 0.09, 0.4], [0, 0.315, 0.06]));
}
function packing(b: Builder): void {
  const { width, depth } = furnitureSize('packing');
  const h = TABLE.height;
  b.body('#9a7c55', [depth, 0.05, width], [0, h - 0.025, 0], 0.01, 'wood');
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      b.box(
        'paint',
        '#566270',
        [0.05, h - 0.05, 0.05],
        [x * (depth / 2 - 0.04), (h - 0.05) / 2, z * (width / 2 - 0.05)],
      );
  // A tray for products, flat cartons below, and tape. What is moved about is drawn by itself.
  const [tx, tz] = [PACKING_AHEAD - TRAY.x, -TRAY.z];
  const { width: bw, depth: bd, height: bh } = BAG;
  b.body('#2f6db0', [bd + 0.08, 0.012, bw + 0.08], [tx, h + 0.006, tz], 0.004);
  for (const s of [-1, 1]) {
    b.box('paint', '#2f6db0', [0.01, 0.06, bw + 0.08], [tx + s * (bd / 2 + 0.035), h + 0.03, tz]);
    b.box('paint', '#2f6db0', [bd + 0.08, 0.06, 0.01], [tx, h + 0.03, tz + s * (bw / 2 + 0.035)]);
  }
  b.box('fabric', '#cfd6dc', [bd, bh * 0.6, bw], [tx, h + 0.027, tz]);
  for (const k of range(5))
    b.box('cardboard', k % 2 ? '#a9825a' : '#b98f5f', [depth - 0.1, 0.018, 0.9], [0, 0.3 + k * 0.02, 0]);
  b.box('paint', '#566270', [depth - 0.06, 0.03, width - 0.1], [0, 0.27, 0]);
  b.fine(() => b.cyl('paint', '#d8c49a', 0.05, 0.05, [-0.21, h + 0.025, -0.18], 'y', 16));
}
function bench(b: Builder): void {
  const { width, depth, height } = BENCH;
  for (const k of range(3))
    b.body('#a98a5f', [0.12, 0.035, width], [(k - 1) * 0.14, height - 0.018, 0], 0.01, 'wood');
  for (const z of [-1, 1]) {
    b.box('paint', '#3f4a56', [depth - 0.04, 0.035, 0.05], [0, height - 0.052, z * (width / 2 - 0.25)]);
    for (const x of [-1, 1])
      b.box(
        'paint',
        '#3f4a56',
        [0.04, height - 0.05, 0.05],
        [x * (depth / 2 - 0.04), (height - 0.05) / 2, z * (width / 2 - 0.25)],
      );
  }
}
function pallets(b: Builder, x: number, z: number): void {
  for (const k of range(6)) {
    const y = k * 0.145;
    for (const i of range(3)) b.box('wood', '#8d6f48', [0.1, 0.09, 1], [x + (i - 1) * 0.5, y + 0.045, z]);
    for (const i of range(5))
      b.box(
        'wood',
        i % 2 ? '#a5855a' : '#b39468',
        [1.2, 0.022, 0.14],
        [x + (k % 2) * 0.015, y + 0.1, z + (i - 2) * 0.21],
      );
  }
}
function bottles(b: Builder, x: number, z: number): void {
  for (const k of range(4)) {
    const at = x - 0.48 + k * 0.32;
    b.cyl('paint', ['#3b7a57', '#5b6672', '#9b3f37', '#5b6672'][k]!, 0.115, 1.25, [at, 0.64, z], 'y', 18);
    b.dome('paint', '#d9dde0', 0.115, [at, 1.26, z]);
    b.cyl('metal', '#aeb9c4', 0.035, 0.14, [at, 1.42, z], 'y', 10);
  }
  for (const y of [0.45, 1.0]) b.box('metal', '#8e99a6', [1.36, 0.04, 0.02], [x, y, z + 0.14]);
  b.box('paint', '#dba91b', [1.36, 1.3, 0.03], [x, 0.65, z - 0.16]);
}
const STORE: Record<Store['kind'], (b: Builder, x: number, z: number) => void> = { shelf, pallets, bottles };

export const DRAW: Record<Furniture['kind'], (b: Builder) => void> = { table, packing, bench };

/** The tables and benches people use on a floor, in its own coordinates. */
export function furnitureParts(floorId: string): Part[] {
  const b = new Builder(true);
  for (const f of FURNITURE) if (f.floorId === floorId) b.placed([f.x, 0, f.z], -f.heading, DRAW[f.kind]);
  for (const { kind, x, z } of STORES[floorId] ?? []) STORE[kind](b, x, z);
  return b.build();
}

/** The box somebody carries about, around its middle. Its long side is across. */
export function boxParts(color: string): Part[] {
  const b = new Builder();
  const { width: w, height: h, depth: d } = BOX;
  const wall = 0.012;
  b.body(color, [d, wall, w], [0, -h / 2 + wall / 2, 0], 0.005);
  for (const s of [-1, 1]) {
    b.body(color, [wall, h, w], [s * (d / 2 - wall / 2), 0, 0], 0.005);
    b.body(color, [d, h, wall], [0, 0, s * (w / 2 - wall / 2)], 0.005);
    b.box('dark', '#1d2530', [0.1, 0.03, 0.003], [0, h * 0.22, s * (w / 2 + 0.001)]);
  }
  b.box('paint', color, [d + 0.02, 0.016, w + 0.02], [0, h / 2 - 0.02, 0]);
  // Samples inside: rolls of tape.
  for (const [k, c] of ['#d9d2c4', '#4d79a8', '#b9564c'].entries())
    b.cyl('fabric', c, 0.05, 0.14, [0, -0.02, (k - 1) * 0.11], 'y', 12);
  return b.build();
}

/** An open carton around its middle, and a bag of products. Their long sides are across. */
export function cartonParts(): Part[] {
  const b = new Builder();
  const { width: w, height: h, depth: d } = CARTON;
  const wall = 0.008;
  b.box('cardboard', '#a98053', [d, wall, w], [0, -h / 2 + wall / 2, 0]);
  for (const s of [-1, 1]) {
    b.box('cardboard', '#b98f5f', [wall, h, w], [s * (d / 2 - wall / 2), 0, 0]);
    b.box('cardboard', '#b98f5f', [d - 2 * wall, h, wall], [0, 0, s * (w / 2 - wall / 2)]);
    // Flaps, folded out.
    b.placed([0, h / 2, s * (w / 2)], 0, (x) =>
      x.box('cardboard', '#c39a6a', [d - 0.01, 0.005, 0.1], [0, -0.022, s * 0.045], [s * 0.45, 0, 0]),
    );
    b.box('paint', '#2f6db0', [0.002, 0.07, 0.16], [s * (d / 2 + 0.001), -0.02, 0]);
  }
  return b.build();
}
export function bagParts(): Part[] {
  const b = new Builder();
  const { width: w, height: h, depth: d } = BAG;
  b.body('#dfe5ea', [d, h * 0.8, w], [0, 0, 0], 0.018, 'fabric');
  // Zippers, seen through it.
  for (const [k, c] of ['#b9564c', '#3d5f8f', '#4a4f55'].entries())
    b.box('paint', c, [d - 0.04, 0.004, 0.032], [0, h * 0.4, (k - 1) * 0.052]);
  return b.build();
}
