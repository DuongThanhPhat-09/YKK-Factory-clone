import { type Builder, range, type V3 } from '../kit';
import {
  build,
  CHROME,
  DARK,
  flow,
  IRON,
  type MachineModel,
  moving,
  PAINT,
  PI,
  press,
  STEEL,
  stepped,
} from './types';

/* Conceptual equipment for slider manufacturing. See the note in weaving.ts. */

const ALLOY = '#aab4bf';
const GOLD = '#d6b25a';
/** A small part shaped roughly like a zipper slider. */
export const sliderPiece = (b: Builder, color = GOLD) => {
  b.box('metal', color, [0.13, 0.05, 0.1], [0, 0, 0]);
  b.box('metal', color, [0.05, 0.05, 0.05], [-0.02, 0.04, 0]);
  b.box('metal', color, [0.12, 0.015, 0.05], [0.06, 0.065, 0], [0, 0, 0.2]);
};

/** Melting and dosing: hopper, furnace drum and a cooled billet conveyor. */
export function materialPrep(): MachineModel {
  return {
    beacon: [1.55, 2.6, 1.35],
    fixed: build((b) => {
      b.box('dark', '#59636f', [3.6, 0.08, 3.1], [0, 0.04, 0]);
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          b.box('paint', PAINT.slate, [0.16, 2.6, 0.16], [x * 1.1, 1.3, z * 1.05 - 0.15]);
          b.box('dark', '#39424d', [0.34, 0.05, 0.34], [x * 1.1, 0.1, z * 1.05 - 0.15]);
        }
      for (const z of [-1.2, 0.9]) b.box('paint', PAINT.slate, [2.3, 0.14, 0.14], [0, 2.5, z]);
      b.cone('metal', STEEL, 1.0, 0.3, 1.1, [0, 2.45, -0.15], 30);
      b.cyl('metal', STEEL, 1.0, 0.75, [0, 3.35, -0.15], 'y', 32);
      b.ring('paint', PAINT.blue, 1.01, 0.06, [0, 3.72, -0.15], [PI / 2, 0, 0]);
      b.fine(() => b.bolts([0, 2.92, -0.15], 1.02, 16, 'y', 0.03));
      // furnace drum with refractory lining and a glowing charge window
      b.cyl('paint', '#7c8794', 0.56, 2.3, [0, 1.35, -0.15], 'x', 30);
      for (const x of [-0.9, -0.3, 0.3, 0.9])
        b.ring('metal', IRON, 0.57, 0.035, [x, 1.35, -0.15], [0, PI / 2, 0]);
      b.body('#4b5765', [0.8, 0.5, 0.2], [-0.2, 1.4, 0.4], 0.04);
      b.box('glow', '#d9702a', [0.56, 0.2, 0.03], [-0.2, 1.42, 0.5]);
      b.pipe(
        '#c9a227',
        0.05,
        [
          [-1.3, 0.3, -1.2],
          [-1.3, 1.0, -0.9],
          [-0.9, 1.0, -0.5],
        ],
        'paint',
      );
      b.valve([-1.3, 0.65, -1.05], 'y', true, 0.06);
      b.pipe('#9aa5b1', 0.14, [
        [-0.5, 3.6, -0.6],
        [-0.5, 4.0, -0.6],
        [-1.7, 4.0, -0.6],
        [-1.7, 0.2, -0.6],
      ]);
      b.motor(-1.45, 1.35, 0.2, 'x', 1.2);
      b.conveyor(0.15, 1.8, 1.05, 0.62, 0.5);
      b.box('metal', STEEL, [0.5, 0.04, 0.6], [0.15, 0.85, 0.75], [0.5, 0, 0]);
      b.cabinet(-1.35, 1.25, 0.8, 1.8, 0.45);
      b.ladder([1.35, 0.08, -1.0], 3.3, 0.4);
      b.panel(1.6, -0.2, PI / 2);
    }),
    moving: [
      moving([0, 3.6, -0.15], { kind: 'spin', axis: 'y', speed: 1.6 }, (b) => {
        for (const a of [0, PI / 2]) b.box('metal', '#8e99a6', [1.8, 0.07, 0.14], [0, 0, 0], [0, a, 0]);
        b.cyl('metal', '#8e99a6', 0.1, 0.6, [0, 0.1, 0]);
      }),
      moving([1.22, 1.35, -0.15], { kind: 'spin', axis: 'x', speed: 3 }, (b) => {
        b.cyl('metal', '#8e99a6', 0.4, 0.12, [0, 0, 0], 'x', 24);
        for (const k of range(3)) b.box('dark', DARK, [0.14, 0.7, 0.07], [0, 0, 0], [(k * PI) / 3, 0, 0]);
      }),
    ],
    flows: [
      flow(
        [
          [0.2, 0.68, 1.05],
          [1.8, 0.68, 1.05],
        ],
        6,
        0.5,
        (b) => b.cyl('metal', ALLOY, 0.06, 0.24, [0, 0, 0], 'z', 10),
      ),
    ],
  };
}

/**
 * Straight-side forming press with strip feed and a die area behind an interlocked guard. Strip, die, ram and crown
 * share one vertical axis; the ram runs on four pillars between the bolster and the crown.
 */
export function formingPress(): MachineModel {
  const [cx, cz] = [0.15, -0.05];
  /** Top of the strip on the lower die, where the stroke ends, and the underside of the crown. */
  const strip = 1.276;
  const crown = 2.925;
}
