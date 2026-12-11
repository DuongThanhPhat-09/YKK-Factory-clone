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
