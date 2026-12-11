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
