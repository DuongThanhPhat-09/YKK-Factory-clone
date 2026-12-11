import * as THREE from 'three';
import { arcZ, type Builder, range, type V3, type Surface } from '../kit';
import {
  build,
  CHROME,
  DARK,
  flow,
  IRON,
  type MachineModel,
  moving,
  type MovingPart,
  PAINT,
  PI,
  press,
  STEEL,
  stepped,
} from './types';

/* Conceptual equipment for the three fastener chains. See the note in weaving.ts. */

const BRASS = '#cf9a4c';
/** What each product line looks like while it is being made. */
const LINE = {
  coil: { accent: PAINT.cream, trim: '#b07a12', tape: '#8a4168', surface: 'chain' as Surface },
  metal: { accent: '#6b7683', trim: PAINT.orange, tape: '#2d3f5c', surface: 'chainMetal' as Surface },
  vislon: { accent: PAINT.white, trim: '#2f8f4a', tape: '#2c6e57', surface: 'chain' as Surface },
};
export type Line = keyof typeof LINE;

/** Web from an unwind reel on the left, under two rollers and up to a rewind reel on the right. */
const webPath = (z: number, reelX = 2.05, reelY = 1.8, r = 0.46): V3[] => [
  ...arcZ(z, -reelX, reelY, r, PI * 0.5, 0, 5),
  ...arcZ(z, -1.5, 1.17, 0.07, PI, PI * 1.5, 4),
  ...arcZ(z, 1.5, 1.17, 0.07, PI * 1.5, PI * 2, 4),
  ...arcZ(z, reelX, reelY, r, PI, PI * 0.5, 5),
];
const DECK = 1.1;

const reels = (z: number, color: string, width: number): MovingPart =>
  moving(
    [
      [-2.05, 1.8, z],
      [2.05, 1.8, z],
    ],
    { kind: 'spin', axis: 'z', speed: -0.66 },
    (b) => {
      b.reel(color, 0.45, width, [0, 0, 0], 'z', '#7d8996');
      b.cyl('metal', IRON, 0.05, width + 0.5, [0, 0, -0.2], 'z', 12);
    },
    { jitter: 0.06 },
  );
const guideRollers = (z: number, width: number): MovingPart =>
  moving(
    [
      [-1.5, 1.17, z],
      [1.5, 1.17, z],
    ],
    { kind: 'spin', axis: 'z', speed: 4.2 },
    (b) => {
      b.cyl('metal', CHROME, 0.066, width, [0, 0, 0], 'z', 14);
      b.box('dark', IRON, [0.134, 0.02, width * 0.96], [0, 0, 0]);
    },
  );

/** Table with reel posts, shared by the chain lines. */
function chainBench(b: Builder, line: Line, z: number): void {
  const c = LINE[line];
  b.feet(4.5, 2);
  b.body(c.accent, [4.7, 0.74, 2.0], [0, 0.52, 0], 0.07);
  b.body(c.trim, [4.74, 0.09, 2.04], [0, 0.92, 0], 0.03);
  b.box('metal', STEEL, [3.4, 0.04, 1.2], [0, 1.0, z]);
  for (const s of [-1, 1]) {
    b.box('paint', PAINT.slate, [0.16, 1.5, 0.16], [s * 2.05, 1.6, z - 0.62]);
    b.box('metal', IRON, [0.2, 0.2, 0.2], [s * 2.05, 1.8, z - 0.55]);
    for (const dz of [-0.36, 0.36]) b.box('metal', STEEL, [0.08, 0.28, 0.05], [s * 1.5, 1.12, z + dz]);
  }
  b.fine(() => {
    for (const x of [-1.5, 0, 1.5]) b.louvre(0.7, 0.28, [x, 0.5, 1.01]);
    b.plate([0.75, 0.78, 1.01], 0.34);
  });
}

// ------------------------------------------------------------------ chain assembly

/** Coil line: two sewing heads join the coil to a pair of tapes. */
function coilStitcher(): MachineModel {
  const z = 0.25;
  const heads = [-0.75, 0.55];
}
