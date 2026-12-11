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

  for (const s of [-1, 1]) {
    windows(k, 'x', w * 0.84, h * 0.66, hd, s, level + (s > 0 ? 0 : 2));
    windows(k, 'z', d * 0.78, h * 0.66, hw, s, level + (s > 0 ? 1 : 3));
    // floor band
    k.box('paint', '#8c96a0', [w + 0.5, 0.35, 0.3], [0, 0.18, s * hd]);
    k.box('paint', '#8c96a0', [0.3, 0.35, d + 0.5], [s * hw, 0.18, 0]);
    // pilasters on the column grid, with downpipes on every other one
    for (const i of range(bays + 1)) {
      const x = -hw + (i * w) / bays;
      k.box('paint', STEEL, [0.45, h, 0.26], [x, h / 2, s * (hd + 0.08)]);
      if (i % 2 === 1) {
        k.cyl('metal', '#9aa5b1', 0.09, h, [x + 0.4, h / 2, s * (hd + 0.2)], 'y', 10);
        k.fine(() => {
          for (const y of [1, h - 1])
            k.box('metal', '#7f8a96', [0.3, 0.06, 0.1], [x + 0.4, y, s * (hd + 0.14)]);
        });
      }
    }
    const zBays = Math.round(d / 8);
    for (const i of range(zBays + 1)) {
      const z = -hd + (i * d) / zBays;
      // Stops short above the door of the transport lane.
      const inDoor =
        level === 1 &&
        DOORS.some(
          (x) =>
            x.buildingId === b.id &&
            x.side === (s < 0 ? 'west' : 'east') &&
            Math.abs(x.z - b.position[1] - z) < 2,
        );
      const y0 = inDoor ? 4.2 : 0;
      k.box('paint', STEEL, [0.26, h - y0, 0.45], [s * (hw + 0.08), (h + y0) / 2, z]);
    }
    // panel joints
    k.fine(() => {
      for (const y of [h * 0.33, h * 0.9]) {
        k.box('dark', '#8a949d', [w, 0.03, 0.02], [0, y, s * (hd + 0.012)]);
        k.box('dark', '#8a949d', [0.02, 0.03, d], [s * (hw + 0.012), y, 0]);
      }
    });
    // wall lamps
    for (const i of range(bays)) {
      const x = -hw + ((i + 0.5) * w) / bays;
      k.box('dark', '#39424d', [0.3, 0.16, 0.3], [x, h * 0.88, s * (hd + 0.16)]);
      k.box('glow', '#ffe2b0', [0.22, 0.03, 0.22], [x, h * 0.865, s * (hd + 0.18)]);
    }
  }
  if (top) {
    for (const s of [-1, 1]) {
      k.box('paint', accent, [w + 0.3, 0.8, 0.2], [0, h - 0.5, s * (hd + 0.1)]);
      k.box('paint', accent, [0.2, 0.8, d + 0.3], [s * (hw + 0.1), h - 0.5, 0]);
    }
    k.body('#141d28', [13.6, 2.2, 0.24], [-hw + 8.4, h - 2.05, hd + 0.25], 0.05, 'dark');
  }
}
