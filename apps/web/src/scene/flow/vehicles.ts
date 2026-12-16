import { DECK_Y, type VehicleType } from '@twin/shared';
import { Builder, type Part, range } from '../kit';

// ------------------------------------------------------------------ models

export interface WheelDef {
  x: number;
  z: number;
}
export interface VehicleModel {
  body: Part[];
  wheel: Part[];
  radius: number;
  wheels: WheelDef[];
}

const four = (x0: number, x1: number, z: number): WheelDef[] => [
  { x: x0, z },
  { x: x0, z: -z },
  { x: x1, z },
  { x: x1, z: -z },
];

/** A wheel about its own axle, with marks that show it turning. */
function wheelParts(r: number, width: number): Part[] {
  const b = new Builder();
  b.cyl('rubber', '#15191f', r, width, [0, 0, 0], 'z', 16);
  b.cyl('metal', '#9aa5b1', r * 0.55, width + 0.01, [0, 0, 0], 'z', 12);
  for (const a of [0, Math.PI / 2])
    b.box('dark', '#20262e', [r * 1, r * 0.16, width + 0.016], [0, 0, 0], [0, 0, a]);
  return b.build();
}

/** Built at the size the shared definitions give, which every vehicle keeps. x is forward, y = 0 the floor. */
const BODIES: Record<VehicleType, { radius: number; wheels: WheelDef[]; build: (b: Builder) => void }> = {
  CART: {
    radius: 0.1,
    wheels: four(-0.42, 0.42, 0.34),
    build: (b) => {
      b.body('#39424d', [1.22, 0.14, 0.84], [0, 0.2, 0], 0.05, 'dark');
      b.box('metal', '#9aa5b1', [1.26, 0.04, 0.9], [0, DECK_Y - 0.02, 0]);
      b.box('dark', '#252c35', [1.2, 0.06, 0.86], [0, DECK_Y - 0.07, 0]);
      b.body('#dba91b', [0.06, 0.12, 0.94], [0.62, 0.2, 0], 0.02);
      b.body('#39424d', [0.06, 0.12, 0.94], [-0.62, 0.2, 0], 0.02, 'dark');
      // front: lights; sides: status strips
      for (const z of [-0.3, 0.3]) b.box('glow', '#e8f4ff', [0.01, 0.05, 0.12], [0.652, 0.21, z]);
      for (const z of [-0.43, 0.43]) b.box('glow', '#39b6d4', [0.7, 0.025, 0.01], [0, 0.25, z]);
    },
  },
  TUGGER: {
    radius: 0.16,
    wheels: four(-0.72, 0.82, 0.4),
    build: (b) => {
      b.box('metal', '#9aa5b1', [1.84, 0.04, 0.96], [-0.2, DECK_Y - 0.02, 0]);
      b.body('#39424d', [2.1, 0.12, 0.6], [-0.05, 0.24, 0], 0.04, 'dark');
      // driving unit with its console
      b.body('#2f7fd0', [0.38, 0.5, 0.94], [0.93, 0.5, 0], 0.08);
      b.body('#39424d', [0.06, 0.14, 0.98], [1.12, 0.25, 0], 0.02, 'dark');
      b.box('dark', '#20262e', [0.08, 0.34, 0.1], [0.92, 0.9, 0]);
      b.box('dark', '#20262e', [0.16, 0.06, 0.5], [0.9, 1.07, 0]);
      b.box('glow', '#2aa7c9', [0.02, 0.1, 0.24], [0.76, 0.68, 0], [0, 0, 0.3]);
      for (const z of [-0.32, 0.32]) b.box('glow', '#e8f4ff', [0.01, 0.08, 0.14], [1.122, 0.55, z]);
      b.cyl('glow', '#e0892a', 0.04, 0.07, [1.0, 0.78, 0.34], 'y', 10);
      // kerbs that keep the load on the deck
      for (const z of [-0.47, 0.47]) b.box('paint', '#dba91b', [1.8, 0.06, 0.02], [-0.2, DECK_Y + 0.01, z]);
    },
  },
  FORKLIFT: {
    radius: 0.22,
    wheels: four(-1.0, -0.14, 0.44),
    build: (b) => {
      b.body('#d9a528', [1.0, 0.5, 0.8], [-0.6, 0.5, 0], 0.1);
      b.body('#39424d', [0.4, 0.62, 1.0], [-1.15, 0.6, 0], 0.1, 'dark');
      b.body('#20262e', [0.42, 0.1, 0.5], [-0.7, 0.8, 0], 0.04, 'dark');
      b.body('#20262e', [0.1, 0.5, 0.5], [-0.93, 1.05, 0], 0.04, 'dark');
      b.box('dark', '#20262e', [0.06, 0.5, 0.06], [-0.22, 0.95, 0]);
      for (const x of [-1.2, -0.12])
        for (const z of [-0.46, 0.46]) b.rod('dark', '#252c35', 0.03, [x, 0.75, z], [x * 0.92, 2.1, z], 8);
      b.body('#252c35', [1.16, 0.06, 1.02], [-0.62, 2.11, 0], 0.02, 'dark');
      for (const i of range(5)) b.box('dark', '#39424d', [0.04, 0.02, 0.9], [-1.0 + i * 0.2, 2.14, 0]);
      // mast, carriage, forks; the pallet's top is the deck
      for (const z of [-0.3, 0.3]) b.box('metal', '#59636f', [0.1, 1.95, 0.1], [0.04, 1.05, z]);
      b.box('metal', '#59636f', [0.06, 0.1, 0.7], [0.04, 1.98, 0]);
      b.box('metal', '#4b545e', [0.05, 0.55, 0.86], [0.12, 0.5, 0]);
      for (const z of [-0.22, 0.22]) b.box('metal', '#39424d', [1.2, 0.05, 0.13], [0.74, 0.2, z]);
      b.box('paint', '#8a6a44', [1.16, 0.035, 0.9], [0.74, DECK_Y - 0.018, 0]);
      for (const z of [-0.4, 0, 0.4]) b.box('paint', '#6f5535', [1.14, 0.09, 0.09], [0.74, 0.28, z]);
      for (const z of [-0.3, 0.3]) b.box('glow', '#ffe3ad', [0.02, 0.1, 0.12], [-0.09, 1.95, z]);
      b.cyl('glow', '#e0892a', 0.05, 0.08, [-0.9, 2.18, 0.3], 'y', 10);
    },
  },
};

const models = new Map<VehicleType, VehicleModel>();
/** Shared geometry. It lives as long as the page. */
export function vehicleModel(type: VehicleType): VehicleModel {
  let m = models.get(type);
  if (!m) {
    const def = BODIES[type];
    const b = new Builder();
    def.build(b);
    m = {
      body: b.build(),
      wheel: wheelParts(def.radius, type === 'CART' ? 0.07 : 0.14),
      radius: def.radius,
      wheels: def.wheels,
    };
    models.set(type, m);
  }
  return m;
}

/** How far container `i` is on board, when `aboard` of them have been moved. 0..1 */
export const onBoard = (i: number, aboard: number): number => Math.min(1, Math.max(0, aboard - i));
