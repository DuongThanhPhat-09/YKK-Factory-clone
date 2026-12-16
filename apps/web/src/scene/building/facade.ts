import {
  type BuildingDef,
  DOOR_HOLE_HALF,
  DOOR_ROTATION,
  doorToScene,
  type DoorDef,
  DOORS,
  holesIn,
  SLIDE_LEAF,
  SLIDE_TRAVEL,
  type WallSide,
} from '@twin/shared';
import { Builder, type Part, range, type V3 } from '../kit';
import { truss } from './Shell';
import { STOREY_BASE } from './walls';

export { STOREY_BASE };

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

/**
 * Doorways in one face of a storey, along that face from its middle in the scene's own direction (x for the south and
 * north faces, z for the east and west ones), with some room either side for what is fixed around them.
 */
function gapsOf(b: BuildingDef, level: number, side: WallSide, room = 0): [number, number][] {
  const mid = side === 'south' || side === 'north' ? b.position[0] : b.position[1];
  return holesIn(b.id, level, side).map((h) => [h.at - mid - h.half - room, h.at - mid + h.half + room]);
}

/** Parts of the stretch from -half to half that are not in a gap. */
function spans(half: number, gaps: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let from = -half;
  for (const [a, b] of [...gaps].sort((x, y) => x[0] - y[0])) {
    if (a > from) out.push([from, Math.min(a, half)]);
    from = Math.max(from, b);
  }
  if (from < half) out.push([from, half]);
  return out;
}

/** Box run along x (`axis` x) or z, at `cross` on the other axis, skipping the gaps. */
function run(
  k: Builder,
  surface: 'paint' | 'dark',
  color: string,
  axis: 'x' | 'z',
  half: number,
  gaps: readonly [number, number][],
  y: number,
  hh: number,
  t: number,
  cross: number,
): void {
  for (const [a, b] of spans(half, gaps)) {
    const [len, mid] = [b - a, (a + b) / 2];
    if (axis === 'x') k.box(surface, color, [len, hh, t], [mid, y, cross]);
    else k.box(surface, color, [t, hh, len], [cross, y, mid]);
  }
}

/**
 * Behind a doorway, seen from outside: a short bay of the floor inside, lit dimly, so that the opening looks into
 * the building and not through it. Wide enough for sliding leaves to run into it, deep enough for the tracks of a
 * sectional door. Built in the frame of the door (see DOOR_ROTATION), placed in the storey.
 */
function bayBehind(k: Builder, b: BuildingDef, d: DoorDef): void {
  const depth = d.kind === 'SECTIONAL' ? 5.4 : 3.3;
  // Open, a sliding leaf runs out to SLIDE_TRAVEL + SLIDE_LEAF from the middle.
  const half = d.kind === 'SLIDING' ? SLIDE_TRAVEL + SLIDE_LEAF + 0.3 : DOOR_HOLE_HALF + 0.05;
  const ceil = 4.7;
  const turn: V3 = [0, DOOR_ROTATION[d.side], 0];
  /** A point of the door's frame, in the storey. */
  const at = (out: number, y: number, along: number): V3 => {
    const [x, yy, z] = doorToScene(d, out, y, along);
    return [x - b.position[0], yy - STOREY_BASE, z - b.position[1]];
  };
  k.box('paint', '#7d858c', [depth, 0.04, 2 * half], at(-0.02 - depth / 2, -0.03, 0), turn);
  k.box('paint', '#3a4149', [depth, 0.08, 2 * half], at(-0.02 - depth / 2, ceil, 0), turn);
  for (const s of [-1, 1])
    k.box('paint', '#59626b', [depth, ceil, 0.1], at(-0.02 - depth / 2, ceil / 2, s * half), turn);
  k.box('dark', '#2a3038', [0.1, ceil, 2 * half], at(-depth, ceil / 2, 0), turn);
  // kick wall at the back, and a lamp
  k.box('paint', '#8d969d', [0.14, 1.15, 2 * half], at(-depth + 0.12, 0.575, 0), turn);
  k.box('glow', '#fff0d6', [0.6, 0.03, 0.1], at(-depth * 0.6, ceil - 0.06, 0), turn);
}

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
    // Doorways in the faces along x (south, north) and along z (east, west), and a little room around them.
    const xGaps = gapsOf(b, level, s > 0 ? 'south' : 'north', 0.05);
    const zGaps = gapsOf(b, level, s > 0 ? 'east' : 'west', 0.05);
    const clearX = (x: number, half: number) => xGaps.every(([a, c]) => x + half < a || x - half > c);
    windows(k, 'x', w * 0.84, h * 0.66, hd, s, level + (s > 0 ? 0 : 2));
    windows(k, 'z', d * 0.78, h * 0.66, hw, s, level + (s > 0 ? 1 : 3));
    // floor band, broken by the doorways
    run(k, 'paint', '#8c96a0', 'x', hw + 0.25, xGaps, 0.18, 0.35, 0.3, s * hd);
    run(k, 'paint', '#8c96a0', 'z', hd + 0.25, zGaps, 0.18, 0.35, 0.3, s * hw);
    // pilasters on the column grid, with downpipes on every other one
    for (const i of range(bays + 1)) {
      const x = -hw + (i * w) / bays;
      if (!clearX(x, 0.6)) continue;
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
    // panel joints, broken by the doorways
    k.fine(() => {
      for (const y of [h * 0.33, h * 0.9]) {
        run(k, 'dark', '#8a949d', 'x', hw, xGaps, y, 0.03, 0.02, s * (hd + 0.012));
        run(k, 'dark', '#8a949d', 'z', hd, zGaps, y, 0.03, 0.02, s * (hw + 0.012));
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

  if (level === 1) {
    // concrete plinth, broken only by the doors
    for (const s of [-1, 1])
      run(
        k,
        'paint',
        '#858d94',
        'z',
        hd,
        gapsOf(b, level, s > 0 ? 'east' : 'west', 0.05),
        0.55,
        1.1,
        0.16,
        s * (hw + 0.02),
      );
    run(k, 'paint', '#858d94', 'x', hw, gapsOf(b, level, 'north', 0.05), 0.55, 1.1, 0.16, -hd - 0.02);
    // what lies behind each doorway
    for (const door of DOORS) if (door.buildingId === b.id) bayBehind(k, b, door);

    DOCKS[b.id]!.forEach((x, n) => {
      const z = hd;
      // One dock is the automatic shipping door (see Doors), which vehicles drive through: its opening is a real one,
      // with its own frame. The others are truck docks with closed doors.
      const open = DOORS.some(
        (q) => q.side === 'south' && q.buildingId === b.id && Math.abs(q.x - b.position[0] - x) < 1,
      );
      if (!open) k.box('paint', '#39424d', [4.0, 4.3, 0.2], [x, 2.15, z + 0.06]);
      // sectional door
      for (const i of open ? [] : range(7)) {
        k.box('paint', i % 2 ? '#dfe5ea' : '#d0d8df', [3.2, 0.5, 0.06], [x, 0.55 + i * 0.5, z + 0.2]);
        k.fine(() => k.box('dark', '#8a949d', [3.2, 0.02, 0.01], [x, 0.8 + i * 0.5, z + 0.235]));
      }
      if (!open) k.box('window', '#ffe7c2', [0.9, 0.22, 0.02], [x, 2.55, z + 0.235]);
      // foam shelter, leveller and buffers: for trucks, so not at the drive-through door
      for (const s of [-1, 1]) {
        if (!open) k.body('#1b2129', [0.4, 3.7, 0.6], [x + s * 1.8, 1.95, z + 0.34], 0.1, 'dark');
        if (!open) k.box('dark', '#10151b', [0.3, 0.5, 0.25], [x + s * 1.1, 0.35, z + 0.5]);
        k.cyl('paint', '#dba91b', 0.13, 1.1, [x + s * 2.35, 0.55, z + 1.3], 'y', 14);
        k.cyl('dark', '#20262e', 0.135, 0.16, [x + s * 2.35, 0.8, z + 1.3], 'y', 14);
      }
      if (!open) k.body('#1b2129', [4.0, 0.45, 0.7], [x, 3.95, z + 0.36], 0.1, 'dark');
      if (!open) k.hazard([3.0, 0.22, 0.12], [x, 0.16, z + 0.5]);
      k.box('paint', accent, [0.8, 0.8, 0.05], [x, 4.75, z + 0.1]);
      for (const i of range(n + 1))
        k.box('paint', '#f3f5f7', [0.07, 0.4, 0.06], [x - (n * 0.13) / 2 + i * 0.13, 4.75, z + 0.11]);
      k.box('glow', '#ffd9a0', [0.4, 0.06, 0.2], [x, 4.28, z + 0.5]);
    });

    // main entrance: curtain wall, canopy, steps
    const ex = ENTRANCE[b.id]!;
    for (const i of range(5))
      for (const j of range(2))
        k.box(
          'window',
          j ? '#cfe4ff' : '#ffe7c2',
          [1.4, 1.75, 0.06],
          [ex - 3 + i * 1.5, 1.0 + j * 1.85, hd + 0.18],
        );
    for (const i of range(6))
      k.box('metal', '#8e99a6', [0.1, 3.8, 0.2], [ex - 3.75 + i * 1.5, 1.9, hd + 0.22]);
    for (const y of [0.1, 1.93, 3.8]) k.box('metal', '#8e99a6', [7.6, 0.1, 0.2], [ex, y, hd + 0.22]);
    k.body(accent, [9, 0.4, 3.4], [ex, 4.1, hd + 1.7], 0.08);
    k.box('glow', '#fff0d6', [7.6, 0.03, 0.12], [ex, 3.885, hd + 1.6]);
    for (const x of [-4, 4]) k.cyl('metal', '#c3ccd5', 0.13, 3.9, [ex + x, 1.95, hd + 2.9], 'y', 18);
    k.box('paint', '#9aa3aa', [9, 0.12, 3.6], [ex, 0.06, hd + 1.8]);
    for (const x of [-5.6, 5.6]) {
      k.body('#7c858c', [1.6, 0.6, 1.2], [ex + x, 0.3, hd + 1.2], 0.05);
      k.body('#3f5a3a', [1.4, 0.6, 1.0], [ex + x, 0.8, hd + 1.2], 0.25, 'fabric');
    }
    // personnel doors and louvres on the long sides
    for (const s of [-1, 1]) {
      for (const z of [-hd + 5, hd - 5]) {
        k.box('paint', '#4b5765', [0.16, 2.3, 1.2], [s * (hw + 0.08), 1.15, z]);
        k.box('glow', '#2fc27e', [0.04, 0.14, 0.5], [s * (hw + 0.18), 2.5, z]);
      }
      for (const z of [-4, 0, 4]) {
        k.box('dark', '#20262e', [0.1, 1.5, 2.6], [s * (hw + 0.08), 2.2, z]);
        for (const i of range(7))
          k.box('metal', '#9aa5b1', [0.12, 0.05, 2.5], [s * (hw + 0.13), 1.6 + i * 0.2, z], [0, 0, s * 0.5]);
      }
    }
  }
  if (b.floors.length > 1) {
    // external escape stair on the right-hand side
    const x = hw + 1.6;
    const s = level % 2 ? 1 : -1;
    const n = 14;
    for (const i of range(n))
      k.box(
        'metal',
        '#8e99a6',
        [1.2, 0.06, 0.4],
        [x, 0.4 + (i * (h - 0.6)) / n, s * (-3.2 + (i * 6.4) / n) - 8],
      );
    for (const dx of [-0.65, 0.65]) {
      k.rod('paint', '#59636f', 0.08, [x + dx, 0.2, s * -3.4 - 8], [x + dx, h - 0.2, s * 3.4 - 8], 6);
      k.rod('paint', '#dba91b', 0.035, [x + dx, 1.3, s * -3.4 - 8], [x + dx, h + 0.8, s * 3.4 - 8], 6);
    }
    for (const z of [-4.2, 4.2]) {
      k.box('paint', '#59636f', [0.16, h, 0.16], [x + 0.75, h / 2, z - 8]);
      k.box('metal', '#8e99a6', [1.6, 0.08, 1.4], [x, h - 0.1, z - 8]);
    }
  }
  return k.build();
}

/** Roof with its structure, y = 0 at roof level. The trusses underneath show when the roof lifts off. */
export function roofParts(b: BuildingDef): Part[] {
  const k = new Builder();
  const { width: w, depth: d } = b;
  const [hw, hd] = [w / 2, d / 2];
  k.box('paint', '#8d959c', [w + 0.6, 0.4, d + 0.6], [0, 0.2, 0]);
  k.box('paint', '#7d858c', [w - 0.6, 0.06, d - 0.6], [0, 0.43, 0]);
  // standing seams
  k.fine(() => {
    for (const i of range(Math.round(w / 2)))
      k.box('paint', '#878f96', [0.06, 0.1, d - 0.8], [-hw + 1 + i * 2, 0.49, 0]);
  });
  for (const s of [-1, 1]) {
    k.box('paint', PANEL, [w + 0.9, 1.0, 0.35], [0, 0.5, s * (hd + 0.25)]);
    k.box('paint', PANEL, [0.35, 1.0, d + 0.9], [s * (hw + 0.25), 0.5, 0]);
    k.box('galvanized', '#9aa5b1', [w + 1.0, 0.06, 0.45], [0, 1.02, s * (hd + 0.25)]);
    k.box('galvanized', '#9aa5b1', [0.45, 0.06, d + 1.0], [s * (hw + 0.25), 1.02, 0]);
  }
  // maintenance walkway with handrail
  k.screen('#8f9aa6', w - 4, 1.0, [0, 0.62, hd - 2.4], 'y');
  k.railing([-hw + 2, 0.55, hd - 1.8], [hw - 2, 0.55, hd - 1.8], 1.0);
  // ladder cage on the back wall
  k.ladder([hw - 4, -b.floorHeight * b.floors.length + 0.3, -hd - 0.45], 1.6, 0.5);
  // rotating ventilators (static here) and skylights
  for (const i of range(5)) {
    const x = -hw + 6 + i * ((w - 12) / 4);
    k.cyl('metal', '#aeb9c4', 0.35, 0.6, [x, 0.75, -hd + 3], 'y', 18);
    k.dome('metal', '#c3ccd5', 0.5, [x, 1.05, -hd + 3], undefined, 0.8);
  }
  const hvac = (x: number, z: number) => {
    k.body('#b9c2c9', [4, 1.6, 2.6], [x, 1.4, z], 0.08);
    k.box('dark', '#59636f', [4.2, 0.2, 2.8], [x, 0.55, z]);
    for (const dx of [-1, 1]) {
      k.cyl('dark', '#252c35', 0.8, 0.16, [x + dx, 2.24, z], 'y', 24);
      k.ring('metal', '#9aa5b1', 0.8, 0.06, [x + dx, 2.31, z], [Math.PI / 2, 0, 0]);
      for (const i of range(4))
        k.box('metal', '#8e99a6', [1.5, 0.02, 0.04], [x + dx, 2.33, z], [0, (i * Math.PI) / 4, 0]);
    }
    k.louvre(3.4, 1.0, [x, 1.4, z + 1.31]);
    // supply duct turning down into the roof
    k.box('metal', '#aab4bd', [4.4, 0.7, 0.8], [x + 4.1, 1.1, z]);
    k.box('metal', '#aab4bd', [0.8, 1.1, 0.8], [x + 6.3, 0.9, z]);
    for (const i of range(4)) k.box('metal', '#8e99a6', [0.06, 0.76, 0.86], [x + 2.6 + i * 1.0, 1.1, z]);
  };
  const skylight = (x: number, z: number, len: number) => {
    k.box('metal', '#9aa5b1', [2.2, 0.3, len + 0.2], [x, 0.6, z]);
    k.box('window', '#ffe7c2', [2.0, 0.1, len], [x, 0.76, z]);
    k.fine(() => {
      for (const i of range(Math.round(len / 1.5)))
        k.box('metal', '#9aa5b1', [2.05, 0.06, 0.06], [x, 0.82, z - len / 2 + i * 1.5]);
    });
  };
  if (b.id === 'F1') {
    for (const x of [-18, -6]) hvac(x, -8);
    hvac(-12, 3);
    for (const i of range(5)) skylight(8 + i * 4, 1, 9);
    for (const x of [-22, -20]) {
      k.cyl('metal', '#aeb9c4', 0.45, 5, [x, 2.8, 9], 'y', 20);
      k.cone('metal', '#9aa5b1', 0.2, 0.6, 0.35, [x, 5.5, 9], 20);
    }
  }
  if (b.id === 'F2') {
    for (const x of [-16, -2]) hvac(x, -8);
    for (const x of [8, 11, 14]) {
      k.cyl('metal', '#aeb9c4', 0.55, 7, [x, 3.8, -12], 'y', 22);
      for (const y of [2, 4.4]) k.ring('metal', '#8e99a6', 0.57, 0.05, [x, y, -12], [Math.PI / 2, 0, 0]);
      k.ring('paint', '#b8352f', 0.57, 0.08, [x, 6.6, -12], [Math.PI / 2, 0, 0]);
    }
    for (const x of [-14, -7]) {
      k.cone('paint', '#c3ccd5', 2.1, 2.7, 3.2, [x, 2.2, 8], 30);
      k.cyl('dark', '#1b2129', 1.9, 0.1, [x, 3.82, 8], 'y', 30);
      for (const y of [1.2, 2.6])
        k.ring('paint', '#9aa5b1', 2.6 - y * 0.18, 0.04, [x, y, 8], [Math.PI / 2, 0, 0]);
    }
    for (const i of range(3)) skylight(6 + i * 5, 4, 8);
    k.pipe(
      '#2f74a8',
      0.22,
      [
        [-14, 0.9, 8],
        [-14, 0.9, 1],
        [4, 0.9, 1],
        [4, 0.9, -12],
        [8, 0.9, -12],
      ],
      'paint',
    );
    k.pipe(
      '#b8503f',
      0.16,
      [
        [-7, 0.9, 8],
        [-7, 0.9, 2],
        [5, 0.9, 2],
        [5, 0.9, -11],
      ],
      'paint',
    );
  }
  if (b.id === 'F3') {
    for (const x of [-20, 0]) hvac(x, -13);
    // rooftop solar (illustrative)
    for (const r of range(4))
      for (const c of range(9)) {
        const x = -24 + c * 5.6;
        const z = -5 + r * 4.4;
        k.box('window', '#0f1826', [5, 0.08, 2.6], [x, 1.1, z], [0.26, 0, 0]);
        k.fine(() => {
          for (const i of range(6))
            k.box('metal', '#a9b7c8', [0.03, 0.09, 2.6], [x - 2.5 + i, 1.105, z], [0.26, 0, 0]);
          for (const i of range(3))
            k.box(
              'metal',
              '#a9b7c8',
              [5, 0.09, 0.03],
              [x, 1.105 - (i - 1) * 0.33 * 0.97, z + (i - 1) * 1.27],
              [0.26, 0, 0],
            );
        });
        for (const dx of [-2, 2]) k.box('metal', '#8e99a6', [0.06, 0.8, 0.06], [x + dx, 0.8, z - 0.9]);
      }
  }
  // structure under the deck
  const bays = Math.max(3, Math.round(w / 8));
  for (const i of range(bays + 1)) truss(k, -hw + 0.4 + (i * (w - 0.8)) / bays, d - 1, -1.5, -0.15);
  for (const i of range(7))
    k.box('paint', '#59636d', [w - 1, 0.14, 0.1], [0, -0.08, -hd + 1 + (i * (d - 2)) / 6]);
  return k.build();
}
