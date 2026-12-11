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
  b.cyl('dark', '#15191f', r, width, [0, 0, 0], 'z', 16);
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
};
