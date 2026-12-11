import { type BuildingDef, DOORS } from '@twin/shared';
import { Builder, type Part, range, type V3 } from '../kit';
import { truss } from './Shell';

export const ACCENT: Record<string, string> = { F1: '#2b6cb0', F2: '#1f8f88', F3: '#bd6a28' };
const PANEL = '#b9c2c9';
const STEEL = '#6b7681';
const LIT = ['#ffd9a0', '#ffe7c2', '#cfe4ff', '#3a3f45', '#ffcf8d'];

const DOCKS: Record<string, number[]> = {
  F1: [12, 17, 22],
  F2: [-16, -11, 16],
  F3: [-24, -18.5, -13, -7.5, -2],
};
const ENTRANCE: Record<string, number> = { F1: -14, F2: 2, F3: 16 };

/** A strip of windows on a face, with frame, mullions and sill. Axis is the direction the strip runs along. */
function windows(
  k: Builder,
  axis: 'x' | 'z',
  len: number,
  y: number,
  face: number,
  sign: number,
  seed: number,
): void {
  const at = (along: number, yy: number, out: number): V3 =>
    axis === 'x' ? [along, yy, sign * (face + out)] : [sign * (face + out), yy, along];
  const size = (along: number, h: number, t: number): V3 => (axis === 'x' ? [along, h, t] : [t, h, along]);
  k.box('dark', '#2a323b', size(len, 1.75, 0.12), at(0, y, 0.02));
  k.box('paint', '#e3e8ec', size(len + 0.3, 0.1, 0.34), at(0, y - 0.92, 0.12));
  k.box('paint', STEEL, size(len + 0.3, 0.12, 0.26), at(0, y + 0.92, 0.1));
  const n = Math.round(len / 1.9);
  for (const i of range(n)) {
    const c = -len / 2 + ((i + 0.5) * len) / n;
    k.box('window', LIT[(i * 7 + seed * 3) % 5]!, size(len / n - 0.14, 1.5, 0.04), at(c, y, 0.09));
    k.fine(() => k.box('paint', '#4a535d', size(len / n - 0.14, 0.05, 0.06), at(c, y + 0.28, 0.1)));
  }
}

/** Facade of one storey, with y = 0 at the bottom of that storey. */
export function storeyParts(b: BuildingDef, level: number): Part[] {
  const k = new Builder();
  const { width: w, depth: d, floorHeight: h } = b;
  const top = level === b.floors.length;
  const accent = ACCENT[b.id]!;
  const [hw, hd] = [w / 2, d / 2];
  const bays = Math.round(w / 8);
}
