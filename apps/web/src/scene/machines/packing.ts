import { arcZ, type Builder, range, type V3 } from '../kit';
import { sliderPiece } from './slider';
import type { Key } from './motion';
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

/* Conceptual equipment for inspection, sorting and packing. See the note in weaving.ts. */

export const carton = (b: Builder) => {
  b.box('fabric', '#b88a56', [0.5, 0.36, 0.42], [0, 0.18, 0]);
  b.box('paint', '#e0cda4', [0.505, 0.006, 0.07], [0, 0.362, 0]);
  b.box('paint', '#f3f5f7', [0.18, 0.12, 0.006], [0.08, 0.2, 0.212]);
};

/** Open carton on its way to the packing head. */
const openCarton = (b: Builder, filled: boolean) => {
  const c = '#b88a56';
  b.box('fabric', c, [0.5, 0.02, 0.42], [0, 0.01, 0]);
  for (const s of [-1, 1]) {
    b.box('fabric', c, [0.5, 0.36, 0.015], [0, 0.18, s * 0.2]);
    b.box('fabric', c, [0.015, 0.36, 0.42], [s * 0.2425, 0.18, 0]);
    b.box('fabric', '#a67a48', [0.5, 0.012, 0.16], [0, 0.33, s * 0.28], [s * 0.5, 0, 0]);
  }
  if (filled) b.body('#c7d6e2', [0.28, 0.07, 0.34], [0, 0.075, 0], 0.03);
};

/** Web inspection: tape or chain crosses a lit table under a scanning camera. */
export function webInspection(surface: 'tape' | 'chain' | 'chainMetal', color: string): MachineModel {
  const lanes = [-0.36, 0, 0.36];
  return {
    beacon: [1.95, 2.45, -1.05],
    fixed: build((b) => {
      b.feet(3.6, 1.9);
      b.body(PAINT.white, [3.8, 0.7, 2.0], [0, 0.5, 0], 0.07);
      b.body(PAINT.navy, [3.84, 0.08, 2.04], [0, 0.88, 0], 0.03);
      b.fine(() => range(3).forEach((i) => b.louvre(0.6, 0.26, [-1.1 + i * 1.1, 0.48, 1.01])));
      // light table
      b.box('metal', STEEL, [2.5, 0.06, 1.5], [0, 0.96, 0]);
      b.box('glow', '#b7d3df', [1.9, 0.012, 1.25], [0, 0.994, 0]);
      // reel stands
      for (const s of [-1, 1])
        for (const z of [-0.8, 0.8]) b.box('paint', PAINT.slate, [0.14, 0.75, 0.1], [s * 1.72, 1.25, z]);
      for (const z of lanes)
        b.ribbon(
          surface,
          color,
          [
            ...arcZ(z, -1.72, 1.5, 0.3, PI * 0.5, PI * 0.1, 4),
            ...arcZ(z, -1.15, 1.1, 0.06, PI, PI * 1.5, 4),
            ...arcZ(z, 1.15, 1.1, 0.06, PI * 1.5, PI * 2, 4),
            ...arcZ(z, 1.72, 1.5, 0.3, PI * 0.9, PI * 0.5, 4),
          ],
          0.26,
          'z',
        );
      // camera gantry with a light hood
      for (const x of [-1.0, 1.0])
        for (const z of [-0.88, 0.88]) b.box('metal', STEEL, [0.07, 1.4, 0.07], [x, 1.6, z]);
      for (const z of [-0.88, 0.88]) b.box('metal', STEEL, [2.1, 0.09, 0.09], [0, 2.28, z]);
      b.box('metal', IRON, [2.0, 0.05, 0.05], [0, 2.22, 0.2]);
      b.pendant(1.15, 1.1, 2.15, 0.45, 0.25);
      b.fine(() => b.body('#e3e8ec', [0.6, 0.1, 0.4], [-1.4, 0.98, 0.8], 0.02));
    }),
    moving: [
      moving([0, 2.1, 0], { kind: 'slide', axis: 'x', amp: 0.75, hz: 0.2 }, (b) => {
        b.box('paint', PAINT.slate, [0.24, 0.14, 1.8], [0, 0.06, 0]);
        for (const z of lanes) {
          b.body(DARK, [0.18, 0.34, 0.2], [0, -0.16, z], 0.02, 'dark');
          b.cyl('metal', '#8e99a6', 0.07, 0.12, [0, -0.38, z], 'y', 14);
        }
        b.box('glow', '#d94a4a', [0.012, 0.008, 1.2], [0, -1.04, 0]);
      }),
      moving(
        [
          [-1.72, 1.5, 0],
          [1.72, 1.5, 0],
        ],
        { kind: 'spin', axis: 'z', speed: -1.1 },
        (b) => {
          for (const z of lanes) b.reel(color, 0.29, 0.28, [0, 0, z], 'z', '#7d8996');
          b.cyl('metal', IRON, 0.04, 1.7, [0, 0, 0], 'z', 10);
        },
        { jitter: 0.06 },
      ),
      moving(
        [
          [-1.15, 1.1, 0],
          [1.15, 1.1, 0],
        ],
        { kind: 'spin', axis: 'z', speed: 4.6 },
        (b) => {
          b.cyl('metal', CHROME, 0.056, 1.3, [0, 0, 0], 'z', 14);
          b.box('dark', IRON, [0.114, 0.015, 1.25], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}

/** Sorting conveyor with scanner arches and swing diverters. Carries loose sliders or bagged zippers. */
export function sorter(load: 'slider' | 'bag'): MachineModel {
  const bins = range(3).map((i) => -1.6 + i * 1.8);
  const z = -0.6;
}
