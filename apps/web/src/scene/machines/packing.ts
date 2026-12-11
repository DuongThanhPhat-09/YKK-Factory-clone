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
}
