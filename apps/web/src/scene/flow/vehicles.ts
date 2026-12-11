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
