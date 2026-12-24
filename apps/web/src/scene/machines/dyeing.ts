import { arcZ, type Builder, range, type V3 } from '../kit';
import { WEB_SPEED } from '../materials/surfaces';
import { rollerSpeed } from './motion';
import {
  build,
  CHROME,
  DARK,
  IRON,
  keyed,
  type Keyframe,
  type MachineModel,
  moving,
  PAINT,
  PI,
  port,
  STEEL,
  turning,
} from './types';

/*
 * Conceptual vessels and dryers. They show that dyeing happens in a closed vessel with circulation and drying;
 * no recipe, chemical or process parameter is represented.
 */
const SHELL = '#c9d1d8';
const GREIGE = '#e6dfcc';

/**
 * Batch dyeing vessel with its beam handling. A beam of woven tape waits in the beam store, behind a shutter. The
 * trolley lifts it off and carries it onto the vessel axis; a shuttle under the beam takes it in along the rails and
 * comes back; the lid closes, the liquor is circulated, the lid opens. The shuttle brings the dyed beam out, the
 * trolley sets it down on the rack and runs back to the store empty. The dyed beam stays on the rack while the next
 * one is fetched, then rolls on and is lowered into the wet-beam box, whose flaps shut over it. So a beam never appears
 * or disappears in view: it comes out of the store and ends in the box. Every step is a share of the job the simulation
 * reports, so the machine stops wherever the job stops.
 */
export const DYE = {
  /** Vessel axis. */
  y: 1.7,
  z: -0.2,
  r: 0.78,
  /** Shell from the dished end to the door flange. */
  back: -2.0,
  front: 0.5,
  /** Beam: wound radius, radius of the end plates, length, and its middle inside the vessel and at the lanes. */
  beam: 0.36,
  plate: 0.4,
  length: 1.5,
  inside: -0.8,
  outside: 1.55,
  /** Axle stubs: radius and distance from the middle of the beam. They lie in the stands and roll on the rack. */
  stub: 0.16,
  ends: 0.87,
  /** Lanes across: beam store, vessel axis, rack. */
  lanes: [-1.56, -0.2, 0.64] as const,
  /** Wet-beam box: its middle across, and the height of a beam in it. */
  box: 1.57,
  boxY: 0.5,
  /** Trolley: how far it lifts a beam off its stand, and how far it drops to run back under one. */
  lift: 0.09,
  under: -0.22,
  /** Lid hinge and how far it opens, in radians. */
  hinge: [0.66, 2.6] as [number, number],
  open: 1.75,
  /** Shares of the job. Those up to `shut` load the machine, those from `lift` unload it. */
  at: {
    /** The dyed beam of the job before: rolls off the rack, is lowered, flaps shut; the empty lift comes back up. */
    roll: [0.02, 0.11],
    lower: [0.12, 0.185],
    cover: [0.19, 0.235],
    rise: [0.32, 0.42],
    /** The next beam: shutter, onto the axis, in, shuttle out, lid shut. */
    door: [0, 0.042],
    cross: [0.055, 0.12],
    push: [0.135, 0.195],
    clear: [0.2, 0.25],
    shut: [0.255, 0.305],
    run: [0.31, 0.61],
    /** Lid open, shuttle in, beam out, onto the rack, trolley back into the store. */
    lift: [0.615, 0.67],
    reach: [0.672, 0.732],
    pull: [0.745, 0.805],
    out: [0.82, 0.87],
    back: [0.9, 0.952],
  },
  /** Both changes happen out of sight: the box is shut, and so is the vessel. */
  swap: [0.5, 0.52],
} as const;

/** Wound beam of tape on its perforated core, with axle stubs, drawn around its middle. */
function beam(b: Builder, color: string): void {
  const { beam: r, plate, length: l, stub } = DYE;
  b.cyl('fabric', color, r, l, [0, 0, 0], 'x', 30);
  for (const s of [-1, 1]) {
    b.cyl('metal', '#aab4bf', plate, 0.03, [(s * (l + 0.03)) / 2, 0, 0], 'x', 30);
    b.cyl('metal', '#8e99a6', stub, 0.16, [s * (l / 2 + 0.09), 0, 0], 'x', 18);
    // spokes, so that it is seen to roll
    for (const k of range(3))
      b.box(
        'dark',
        '#59636f',
        [0.014, plate * 1.9, 0.05],
        [(s * (l + 0.07)) / 2, 0, 0],
        [(k * PI) / 3, 0, 0],
      );
  }
}

export function dyeing(): MachineModel {
  const { y, z, r, back, front, lanes, hinge, plate, stub, ends, box, boxY } = DYE;
  const mid = (back + front) / 2;
  const len = front - back;
  const t = DYE.at;
  const dx = DYE.outside - DYE.inside;
  /** Top of rails at `railZ` either side of the axis that carry the beam by its end plates. */
  const railZ = 0.24;
  const rail = y - Math.sqrt(plate * plate - railZ * railZ);
  /** Stands hold the beam by its axle stubs, at either end of the trolley. */
  const stands = [DYE.outside - ends, DYE.outside + ends];
  /** The beam store behind the loading area: from, to across, and its roof. Its shutter has two leaves. */
  const store = { z0: -2.06, z1: -1.07, x0: 0.6, x1: 2.5, top: 2.3, sill: 0.72 };
  const leaf = (store.top - 0.1 - store.sill) / 2;
  /** The wet-beam box in front of the rack. */
  const bin = { z0: 1.1, z1: 2.04, top: 0.92 };
  const flaps = [0.36, bin.z1 - bin.z0 - 0.36];
  const drop = boxY - y;
  const roll = (box - lanes[2]) / stub;
  /** Deck the trolley runs on. */
  const deck = 0.62;
  /** Addition tank: x, z, radius, height. */
  const [tx, tz, tr, th] = [-1.95, 1.4, 0.3, 0.85];
  /** Lid: closed at 0, swung up and out at `open`. */
  const lid: Keyframe[] = [
    { t: 0, angle: DYE.open },
    { t: t.shut[0], angle: DYE.open },
    { t: t.shut[1], angle: 0 },
    { t: t.lift[0], angle: 0 },
    { t: t.lift[1], angle: DYE.open },
    { t: 1, angle: DYE.open },
  ];
  /** Head of the trolley: up under the beam, across, level with the rails of the vessel, and the same back. */
  const head: Keyframe[] = [
    { t: 0, at: [0, 0, lanes[0] - z] },
    { t: t.door[1], at: [0, 0, lanes[0] - z] },
    { t: t.cross[0], at: [0, DYE.lift, lanes[0] - z] },
    { t: t.cross[1], at: [0, DYE.lift, 0] },
    { t: t.push[0] - 0.005, at: [0, 0, 0] },
    { t: t.pull[1], at: [0, 0, 0] },
    { t: t.out[0], at: [0, DYE.lift, 0] },
    { t: t.out[1], at: [0, DYE.lift, lanes[2] - z] },
    { t: t.out[1] + 0.015, at: [0, 0, lanes[2] - z] },
    { t: t.back[0], at: [0, DYE.under, lanes[2] - z] },
    { t: t.back[1], at: [0, DYE.under, lanes[0] - z] },
    { t: 1, at: [0, 0, lanes[0] - z] },
  ];
  /** Needles: at the stop with the vessel open, up while it runs. */
  const needle = (high: number): Keyframe[] => [
    { t: 0, angle: 2.1 },
    { t: t.run[0], angle: 2.1 },
    { t: t.run[0] + 0.08, angle: high },
    { t: t.run[1] - 0.06, angle: high },
    { t: t.run[1], angle: 2.1 },
    { t: 1, angle: 2.1 },
  ];
  const gauges: V3[] = [
    [-1.5, y + 0.42, z + r + 0.16],
    [-1.1, y + 0.42, z + r + 0.16],
  ];
  return {
    beacon: [0.5, 2.95, 1.82],
    progress: { pos: [-0.25, 1.05, 1.62], height: 0.95 },
    ports: {
      input: port([DYE.outside, y, lanes[0]], [0, 0, 1]),
      // at the door, where the beam goes in and comes out
      process: [front + 0.1, y, z],
      output: port([DYE.outside, y, lanes[2]], [0, 0, 1]),
    },
    phases: [
      { from: 0, phase: 'MATERIAL_LOADING' },
      { from: t.push[0], phase: 'MATERIAL_POSITIONING' },
      { from: t.run[0], phase: 'PROCESSING' },
      { from: t.lift[0], phase: 'MATERIAL_UNLOADING' },
      { from: t.back[1], phase: 'CYCLE_COMPLETE' },
    ],
    fixed: build((b) => {
      b.box('dark', '#59636f', [5.1, 0.1, 3.9], [0, 0.05, 0]);
      // ---- saddles
      for (const x of [back + 0.45, front - 0.55]) {
        b.box('paint', PAINT.slate, [0.24, y - r * 0.55, 1.5], [x, 0.1 + (y - r * 0.55) / 2, z]);
        b.box('paint', PAINT.slate, [0.5, 0.06, 1.7], [x, 0.13, z]);
        b.fine(() => b.bolts([x, 0.17, z], 0.6, 6, 'y', 0.025));
      }
      // ---- vessel: shell, dished end, bands, insulation seams, nameplate
      b.tube('metal', SHELL, r, len, [mid, y, z], 'x', 44);
      // the inside, seen through the open door: lining, and a perforated plate at the back
      b.tube('metal', '#8f9aa5', r - 0.04, len, [mid, y, z], 'x', 36, true);
      b.cyl('dark', '#59636f', r - 0.04, 0.02, [back + 0.06, y, z], 'x', 36);
      b.fine(() => {
        for (const rr of [0.25, 0.5, 0.75])
          b.ring('metal', '#8e99a6', rr, 0.012, [back + 0.075, y, z], [0, PI / 2, 0]);
      });
      b.dome('metal', SHELL, r, [back, y, z], [0, 0, PI / 2], 0.45);
      for (const x of [back + 0.3, mid, front - 0.25])
        b.ring('metal', '#8e99a6', r + 0.005, 0.03, [x, y, z], [0, PI / 2, 0]);
      b.fine(() => {
        for (const a of [0.18, 0.82])
          b.box(
            'dark',
            '#8a95a1',
            [len - 0.1, 0.012, 0.012],
            [mid, y + Math.sin(a * PI) * (r + 0.002), z + Math.cos(a * PI) * (r + 0.002)],
          );
        b.plate([mid - 0.4, y - 0.1, z + r + 0.005], 0.42);
      });
      // door flange on the vessel, with the hinge bracket above it
      b.ring('paint', PAINT.blue, r + 0.04, 0.1, [front + 0.02, y, z], [0, PI / 2, 0]);
      for (const s of [-1, 1])
        b.body(PAINT.blue, [0.22, 0.16, 0.06], [hinge[0] - 0.05, hinge[1] + 0.01, z + s * 0.2], 0.02);
      b.cyl('metal', CHROME, 0.045, 0.5, [hinge[0], hinge[1], z], 'z', 12);
      // inner rails the beam runs on
      for (const s of [-1, 1])
        b.box('metal', STEEL, [len + 0.1, 0.06, 0.06], [mid + 0.15, rail - 0.03, z + s * railZ]);
      // ---- top: manway, safety valve, vent to the floor
      b.cyl('metal', SHELL, 0.28, 0.24, [back + 0.6, y + r + 0.09, z], 'y', 26);
      b.cyl('metal', '#9aa5b1', 0.37, 0.06, [back + 0.6, y + r + 0.22, z], 'y', 26);
      b.fine(() => b.bolts([back + 0.6, y + r + 0.26, z], 0.32, 10, 'y', 0.028));
      b.pipe('#b9c4ce', 0.06, [
        [mid + 0.5, y + r - 0.05, z],
        [mid + 0.5, y + r + 0.5, z],
        [mid + 0.5, y + r + 0.5, -1.8],
        [mid + 0.5, 0.15, -1.8],
      ]);
      b.valve([mid + 0.5, y + r + 0.25, z], 'y', false, 0.06);
      // ---- gauge board: pressure and temperature, needles move
      b.box('paint', PAINT.slate, [0.9, 0.34, 0.06], [-1.3, y + 0.42, z + r + 0.1]);
      b.rod('metal', IRON, 0.025, [-1.3, y + 0.25, z + r + 0.1], [-1.3, y + 0.1, z + r - 0.08]);
      for (const g of gauges) {
        b.cyl('metal', '#9aa5b1', 0.12, 0.05, g, 'z', 22);
        b.cyl('paint', '#f3f5f7', 0.103, 0.02, [g[0], g[1], g[2] + 0.022], 'z', 22);
        b.fine(() => b.ring('paint', '#c9302c', 0.08, 0.006, [g[0], g[1], g[2] + 0.033], [0, 0, 0]));
      }
      // ---- circulation: heat exchanger under the front, pump, colour-coded pipework
      const hx: V3 = [-1.0, 0.45, 0.6];
      b.cyl('metal', SHELL, 0.22, 1.6, hx, 'x', 24);
      for (const x of [hx[0] - 0.8, hx[0] + 0.8]) b.flange([x, hx[1], hx[2]], 0.17, 'x');
      for (const x of [hx[0] - 0.55, hx[0] + 0.55])
        b.box('paint', PAINT.slate, [0.12, 0.26, 0.4], [x, 0.18, hx[2]]);
      b.pump(-0.02, 0.45, 1.15, 0.8);
      b.pipe(
        '#2f74a8',
        0.075,
        [
          [0.35, 0.45, 1.15],
          [0.35, 0.45, 0.6],
          [hx[0] + 0.8, 0.45, 0.6],
        ],
        'paint',
      );
      b.pipe(
        '#b8503f',
        0.075,
        [
          [hx[0] - 0.8, 0.45, 0.6],
          [-2.05, 0.45, 0.6],
          [-2.05, 0.45, z],
          [-2.05, y - 0.3, z],
          [back - 0.3, y - 0.3, z],
        ],
        'paint',
      );
      b.pipe(
        '#2f74a8',
        0.075,
        [
          [mid, y - r - 0.02, z],
          [mid, 0.3, z],
          [mid, 0.3, 1.15],
          [-0.44, 0.3, 1.15],
          [-0.44, 0.45, 1.15],
        ],
        'paint',
      );
      b.valve([mid, 0.62, z], 'y', true, 0.07);
      b.valve([-2.05, 0.45, 0.0], 'z', false, 0.075);
      // ---- addition tank with agitator
      for (const a of [0.5, 2.6, 4.7]) {
        const [px, pz] = [tx + Math.cos(a) * tr * 0.8, tz + Math.sin(a) * tr * 0.8];
        b.rod('metal', '#8e99a6', 0.03, [px, 0.1, pz], [px, 0.55, pz]);
      }
      b.cone('metal', SHELL, tr, 0.1, 0.26, [tx, 0.5, tz], 26);
      b.cyl('metal', SHELL, tr, th, [tx, 0.63 + th / 2, tz], 'y', 28);
      b.ring('metal', '#9aa5b1', tr, 0.025, [tx, 0.63 + th, tz], [PI / 2, 0, 0]);
      b.motor(tx, 0.63 + th + 0.4, tz, 'y', 0.6);
      b.box('paint', PAINT.slate, [tr * 2, 0.05, 0.12], [tx, 0.63 + th + 0.06, tz]);
      b.pipe('#b9c4ce', 0.045, [
        [tx + tr, 0.75, tz],
        [tx + 0.6, 0.75, tz],
        [tx + 0.6, 0.75, z + r * 0.75],
        [tx + 0.6, y - 0.4, z + r * 0.75],
      ]);
      // ---- stands for the axle at each end of a lane: in the store, and the rack
      for (const zz of [lanes[0], lanes[2]])
        for (const x of stands) {
          b.box('paint', PAINT.yellow, [0.1, y - stub - 0.1, 0.14], [x, (y - stub) / 2 + 0.03, zz]);
          b.box('paint', PAINT.yellow, [0.2, 0.04, 0.4], [x, 0.12, zz]);
        }
      for (const x of stands) {
        // in the store the axle lies between two cheeks
        b.box('dark', '#39424d', [0.1, 0.05, 0.42], [x, y - stub - 0.025, lanes[0]]);
        for (const s of [-1, 1])
          b.box('dark', '#39424d', [0.1, 0.08, 0.05], [x, y - stub + 0.02, lanes[0] + s * 0.19]);
        // on the rack it rolls forward along a rail, up to the lift of the box
        b.box('metal', STEEL, [0.1, 0.06, 1.02], [x, y - stub - 0.03, 0.91]);
        b.box('dark', '#39424d', [0.1, 0.1, 0.05], [x, y - stub + 0.02, 0.43]);
      }
      // ---- track of the trolley, from the store to the rack
      const track: [number, number] = [store.z0 + 0.06, lanes[2] + 0.36];
      const [length, middle] = [track[1] - track[0], (track[0] + track[1]) / 2];
      for (const x of [1.05, 2.05]) {
        b.box('paint', PAINT.slate, [0.14, 0.14, length], [x, deck - 0.1, middle]);
        b.box('metal', STEEL, [0.05, 0.03, length], [x, deck - 0.015, middle]);
        for (const zz of [track[0] + 0.1, middle, track[1] - 0.1])
          b.box('paint', PAINT.slate, [0.12, deck - 0.25, 0.12], [x, (deck - 0.05) / 2, zz]);
      }
      b.box('dark', '#39424d', [0.06, 0.04, length - 0.1], [1.55, deck - 0.06, middle]);
      b.fine(() => b.dragChain([2.3, deck - 0.05, -0.4], 1.1, 0.08, 'z', 0.08));
      // ---- beam store: walls, roof, and the guides of its shutter
      const depth = store.z1 - store.z0;
      const width = store.x1 - store.x0;
      const [sx, sz] = [(store.x0 + store.x1) / 2, (store.z0 + store.z1) / 2];
      for (const x of [store.x0 - 0.02, store.x1 + 0.02])
        b.box('paint', PAINT.white, [0.04, store.top - 0.1, depth], [x, store.top / 2 + 0.05, sz]);
      b.box(
        'paint',
        PAINT.white,
        [width, store.top - 0.1, 0.04],
        [sx, store.top / 2 + 0.05, store.z0 + 0.02],
      );
      b.body(PAINT.blue, [width + 0.12, 0.08, depth + 0.02], [sx, store.top + 0.04, sz], 0.02);
      b.box('dark', '#10161e', [width - 0.02, 0.02, depth - 0.08], [sx, 0.115, sz]);
      for (const x of [store.x0, store.x1])
        b.box(
          'metal',
          IRON,
          [0.04, store.top + leaf + 0.02, 0.09],
          [x, (store.top + leaf) / 2 + 0.1, store.z1],
        );
      b.box('metal', IRON, [width, 0.06, 0.09], [sx, store.top + leaf + 0.08, store.z1]);
      b.fine(() => {
        b.louvre(0.6, 0.3, [sx, 0.35, store.z1 + 0.005]);
        b.hazard([width - 0.1, 0.08, 0.01], [sx, store.sill - 0.06, store.z1 + 0.01]);
      });
      // ---- wet-beam box: walls, and at each end the mast of the lift, outside the flaps
      const bz = (bin.z0 + bin.z1) / 2;
      const bd = bin.z1 - bin.z0;
      for (const zz of [bin.z0 + 0.015, bin.z1 - 0.015])
        b.box('metal', STEEL, [width, bin.top - 0.1, 0.03], [sx, bin.top / 2 + 0.05, zz]);
      for (const x of [store.x0 + 0.015, store.x1 - 0.015])
        b.box('metal', STEEL, [0.03, bin.top - 0.1, bd], [x, bin.top / 2 + 0.05, bz]);
      b.box('dark', '#161a20', [width - 0.04, 0.02, bd - 0.04], [sx, 0.115, bz]);
      b.box('paint', PAINT.teal, [width + 0.01, 0.08, 0.01], [sx, bin.top - 0.08, bin.z1 + 0.003]);
      b.fine(() => b.plate([sx, 0.55, bin.z1 + 0.004], 0.4));
      for (const s of [-1, 1])
        b.box('metal', IRON, [0.05, y - 0.2, 0.12], [sx + s * 0.965, (y - 0.2) / 2 + 0.1, bin.z1 - 0.12]);
      // ---- operator side: control cabinet and screen
      b.cabinet(-0.75, 1.65, 0.85, 1.85, 0.5);
      b.screenUnit([0.15, 1.45, 1.75], 0);
      b.box('dark', '#39424d', [0.22, 1.1, 0.16], [-0.25, 1.55, 1.62]);
      b.box('dark', '#10161e', [0.16, 0.98, 0.02], [-0.25, 1.55, 1.705]);
      b.box('metal', IRON, [0.08, 1.0, 0.08], [-0.25, 0.55, 1.62]);
      b.cableTray(
        [
          [-0.5, 1.9, 1.45],
          [-0.5, 2.45, 1.45],
          [-0.5, 2.45, z + 0.55],
        ],
        0.16,
      );
    }),
    moving: [
      // lid: disc, clamp ring, sight glass, lugs and hand wheel, swinging on the hinge above it
      keyed([hinge[0], hinge[1], z], 'z', lid, (b) => {
        const c: V3 = [front + 0.1 - hinge[0], y - hinge[1], 0];
        b.cyl('metal', '#aab4bf', r + 0.04, 0.08, c, 'x', 40);
        b.ring('paint', PAINT.blue, r - 0.02, 0.06, [c[0] + 0.05, c[1], 0], [0, PI / 2, 0]);
        b.ring('metal', '#d6dde4', 0.3, 0.05, [c[0] + 0.06, c[1], 0], [0, PI / 2, 0]);
        b.cyl('glass', '#bfe6f5', 0.29, 0.02, [c[0] + 0.07, c[1], 0], 'x', 26);
        for (const i of range(8)) {
          const a = (i * PI) / 4 + PI / 8;
          b.body(
            IRON,
            [0.14, 0.11, 0.14],
            [c[0] + 0.04, c[1] + Math.sin(a) * (r - 0.02), Math.cos(a) * (r - 0.02)],
            0.025,
            'metal',
            [-a, 0, 0],
          );
        }
        b.ring('paint', '#b8352f', 0.2, 0.025, [c[0] + 0.16, c[1] - 0.45, 0], [0, PI / 2, 0]);
        b.rod('metal', CHROME, 0.02, [c[0] + 0.04, c[1] - 0.45, 0], [c[0] + 0.16, c[1] - 0.45, 0]);
        b.box('paint', PAINT.blue, [0.12, -c[1] - 0.2, 0.28], [-0.05, (c[1] + 0.2) / 2 - 0.05, 0]);
      }),
      // transfer trolley: its frame runs across on the track
      keyed(
        [DYE.outside, deck, z],
        'x',
        [
          { t: 0, at: [0, 0, lanes[0] - z] },
          { t: t.cross[0], at: [0, 0, lanes[0] - z] },
          { t: t.cross[1], at: [0, 0, 0] },
          { t: t.out[0], at: [0, 0, 0] },
          { t: t.out[1], at: [0, 0, lanes[2] - z] },
          { t: t.back[0], at: [0, 0, lanes[2] - z] },
          { t: t.back[1], at: [0, 0, lanes[0] - z] },
          { t: 1, at: [0, 0, lanes[0] - z] },
        ],
        (b) => {
          b.box('paint', PAINT.orange, [1.36, 0.1, 0.62], [0, 0.11, 0]);
          for (const x of [-0.5, 0.5])
            for (const zz of [-0.24, 0.24]) b.cyl('dark', DARK, 0.06, 0.06, [x, 0.06, zz], 'x', 14);
          for (const x of [-0.45, 0.45]) b.cyl('metal', IRON, 0.1, 0.3, [x, 0.28, 0], 'y', 16);
          b.hazard([1.2, 0.08, 0.01], [0, 0.11, 0.316]);
        },
      ),
      // ...and its head, with rails level with those in the vessel, goes up and down on two cylinders
      keyed([DYE.outside, rail, z], 'x', head, (b) => {
        for (const s of [-1, 1]) b.box('metal', STEEL, [1.6, 0.06, 0.06], [0, -0.03, s * railZ]);
        for (const x of [-0.45, 0.45]) {
          b.box('paint', PAINT.orange, [0.1, 0.08, 0.62], [x, -0.2, 0]);
          for (const s of [-1, 1]) b.box('paint', PAINT.orange, [0.1, 0.12, 0.05], [x, -0.11, s * railZ]);
          b.cyl('metal', CHROME, 0.05, 0.4, [x, -0.42, 0], 'y', 14);
        }
      }),
      // shuttle that runs on those rails, under the beam: takes it in, comes back, and fetches it again
      keyed(
        [DYE.outside, rail, z],
        'x',
        [
          ...head.filter((k) => k.t < t.push[0]),
          { t: t.push[0] },
          { t: t.push[1], at: [-dx, 0, 0] },
          { t: t.clear[0], at: [-dx, 0, 0] },
          { t: t.clear[1] },
          { t: t.reach[0] },
          { t: t.reach[1], at: [-dx, 0, 0] },
          { t: t.pull[0], at: [-dx, 0, 0] },
          { t: t.pull[1] },
          ...head.filter((k) => k.t > t.pull[1]),
        ],
        (b) => {
          b.body(PAINT.yellow, [0.9, 0.07, 0.3], [0, -0.095, 0], 0.015);
          for (const x of [-0.36, 0.36]) {
            b.box('dark', DARK, [0.14, 0.025, 0.2], [x, -0.05, 0]);
            for (const s of [-1, 1]) b.cyl('dark', DARK, 0.04, 0.05, [x, -0.1, s * 0.18], 'z', 12);
          }
        },
      ),
      // shutter of the store: the upper leaf goes up its own height, the lower one twice that
      ...[1, 2].map((n) =>
        keyed(
          [DYE.outside, store.sill + leaf * (2.5 - n), store.z1 + (n === 1 ? -0.015 : 0.015)],
          'x',
          [
            { t: 0 },
            { t: t.door[1], at: [0, leaf * n, 0] },
            { t: 0.1, at: [0, leaf * n, 0] },
            { t: 0.15 },
            { t: 0.84 },
            { t: t.out[1] + 0.02, at: [0, leaf * n, 0] },
            { t: t.back[1] + 0.002, at: [0, leaf * n, 0] },
            { t: 1 },
          ],
          (b) => {
            b.box('paint', '#c9d1d8', [store.x1 - store.x0 - 0.05, leaf, 0.02], [0, 0, 0]);
            b.fine(() =>
              range(5).forEach((i) =>
                b.box('dark', '#8a95a1', [store.x1 - store.x0 - 0.06, 0.012, 0.024], [0, (i - 2) * 0.14, 0]),
              ),
            );
          },
        ),
      ),
      // a beam of woven tape: out of the store, across onto the axis, in, and left inside for the run
      keyed(
        [DYE.inside, y, z],
        'x',
        [
          { t: 0, at: [dx, 0, lanes[0] - z] },
          { t: t.door[1], at: [dx, 0, lanes[0] - z] },
          { t: t.cross[0], at: [dx, DYE.lift, lanes[0] - z] },
          { t: t.cross[1], at: [dx, DYE.lift, 0] },
          { t: t.push[0] - 0.005, at: [dx, 0, 0] },
          { t: t.push[0], at: [dx, 0, 0] },
          { t: t.push[1], at: [0, 0, 0] },
          { t: DYE.swap[1], at: [0, 0, 0], show: false },
          { t: 1, show: false },
        ],
        (b) => beam(b, GREIGE),
        { material: true },
      ),
      // the dyed beam of the job before leaves the rack; then, from inside the vessel, the one of this job takes its place
      keyed(
        [DYE.inside, y, z],
        'x',
        [
          { t: 0, at: [dx, 0, lanes[2] - z] },
          { t: t.roll[0], at: [dx, 0, lanes[2] - z] },
          { t: t.roll[1], at: [dx, 0, box - z], angle: roll },
          { t: t.lower[0], at: [dx, 0, box - z], angle: roll },
          { t: t.lower[1], at: [dx, drop, box - z], angle: roll },
          { t: DYE.swap[0], at: [dx, drop, box - z], angle: roll, show: false },
          { t: DYE.swap[1], at: [0, 0, 0] },
          { t: t.pull[0], at: [0, 0, 0] },
          { t: t.pull[1], at: [dx, 0, 0] },
          { t: t.out[0], at: [dx, DYE.lift, 0] },
          { t: t.out[1], at: [dx, DYE.lift, lanes[2] - z] },
          { t: t.out[1] + 0.015, at: [dx, 0, lanes[2] - z] },
          { t: 1, at: [dx, 0, lanes[2] - z] },
        ],
        (b) => beam(b, '#ffffff'),
        { material: true, tint: true },
      ),
      // lift of the box: two short rails on masts, level with the rack until the beam has rolled onto them
      keyed(
        [DYE.outside, y - stub, box],
        'x',
        [
          { t: 0 },
          { t: t.lower[0] },
          { t: t.lower[1], at: [0, drop, 0] },
          { t: t.rise[0], at: [0, drop, 0] },
          { t: t.rise[1] },
          { t: 1 },
        ],
        (b) => {
          for (const s of [-1, 1]) {
            b.box('metal', STEEL, [0.1, 0.06, 0.38], [s * ends, -0.03, 0.04]);
            b.box('dark', '#39424d', [0.1, 0.14, 0.05], [s * ends, 0.05, 0.205]);
            b.box('paint', PAINT.orange, [0.05, 0.2, 0.16], [s * 0.93, -0.12, 0.35]);
            b.box('paint', PAINT.orange, [0.05, 0.06, 0.4], [s * 0.93, -0.09, 0.2]);
          }
        },
      ),
      // flaps of the box: stand up while the beam goes in, shut for the rest of the time
      ...flaps.map((w, i) =>
        keyed(
          [DYE.outside, bin.top, i ? bin.z1 : bin.z0],
          'x',
          [
            { t: 0 },
            { t: 0.055, angle: (i ? 1 : -1) * (PI / 2) },
            { t: t.cover[0], angle: (i ? 1 : -1) * (PI / 2) },
            { t: t.cover[1] },
            { t: 1 },
          ],
          (b) => {
            b.box('metal', '#9aa5b1', [1.58, 0.02, w - 0.005], [0, 0.01, ((i ? -1 : 1) * w) / 2]);
            b.cyl('metal', IRON, 0.02, 1.58, [0, 0, 0], 'x', 8);
            b.fine(() => b.box('dark', DARK, [0.3, 0.03, 0.03], [0, 0.04, (i ? -1 : 1) * (w - 0.08)]));
          },
        ),
      ),
      // circulation pump coupling and agitator: only while the liquor circulates
      turning([-0.02 - 0.32 * 0.8, 0.45, 1.15], 'x', 25, [t.run[0], t.run[1]], (b) =>
        b.box('paint', PAINT.yellow, [0.08, 0.18, 0.05], [0, 0, 0]),
      ),
      turning([tx, 0.63 + th + 0.12, tz], 'y', 18, [t.run[0], t.run[1]], (b) => {
        b.cyl('metal', CHROME, 0.03, 0.26, [0, 0, 0], 'y', 8);
        b.box('paint', PAINT.yellow, [0.18, 0.05, 0.05], [0, 0.02, 0]);
      }),
      ...gauges.map((g, i) =>
        keyed([g[0], g[1], g[2] + 0.036], 'z', needle(i ? -0.2 : -0.9), (b) =>
          b.box('dark', '#c9302c', [0.012, 0.085, 0.008], [0, 0.034, 0]),
        ),
      ),
    ],
    flows: [],
  };
}
/** Drying tunnel: tape passes through heated chambers on rollers. */
export function dryer(): MachineModel {
  const lanes = [-0.54, -0.18, 0.18, 0.54];
  const chambers = range(4).map((i) => -1.95 + i * 1.3);
  return {
    beacon: [3.0, 2.95, 1.2],
    ports: {
      input: port([-3.1, 1.3, 0], [1, 0, 0]),
      process: [0.65, 1.45, 1.2],
      output: port([3.1, 1.3, 0], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.feet(5.1, 2.1);
      b.box('dark', '#4b5765', [5.3, 0.16, 2.3], [0, 0.24, 0]);
      for (const x of chambers) {
        b.body('#d7dcdf', [1.27, 1.75, 2.3], [x, 1.2, 0], 0.05);
        // access door with window and latch
        b.body('#c3cad0', [1.08, 1.3, 0.06], [x, 1.16, 1.17], 0.03);
        b.box('dark', '#1c232c', [0.62, 0.34, 0.02], [x, 1.45, 1.205]);
        b.box('glow', '#c9682a', [0.54, 0.26, 0.012], [x, 1.45, 1.212]);
        b.box('metal', STEEL, [0.04, 0.42, 0.06], [x + 0.46, 1.0, 1.23]);
        b.fine(() => {
          for (const yy of [0.7, 1.6]) b.cyl('metal', '#8f9ba8', 0.03, 0.12, [x - 0.53, yy, 1.21], 'y', 8);
          b.louvre(0.7, 0.2, [x, 0.75, 1.205]);
        });
        // roof fan housing and burner box
        b.cyl('metal', '#9aa5b1', 0.42, 0.2, [x, 2.18, 0.3], 'y', 28);
        b.ring('dark', DARK, 0.42, 0.035, [x, 2.28, 0.3], [PI / 2, 0, 0]);
        b.body(PAINT.orange, [0.7, 0.4, 0.6], [x, 2.28, -0.65], 0.05);
        b.cyl('metal', '#b4bec8', 0.12, 0.3, [x, 2.6, -0.65], 'y', 14);
      }
      b.box('paint', PAINT.orange, [5.24, 0.1, 2.34], [0, 2.05, 0]);
      // exhaust header and stack
      b.cyl('metal', '#b4bec8', 0.18, 4.6, [0, 2.78, -0.65], 'x', 22);
      b.cyl('metal', '#b4bec8', 0.2, 0.6, [2.1, 2.95, -0.65], 'y', 22);
      b.fine(() =>
        b.pipe(
          '#c9a227',
          0.045,
          [
            [-2.5, 2.5, -1.02],
            [2.75, 2.5, -1.02],
            [2.75, 0.1, -1.25],
          ],
          'paint',
        ),
      );
      // entry and exit roller stands
      for (const s of [-1, 1]) {
        for (const zz of [-0.95, 0.95]) {
          b.box('paint', PAINT.slate, [0.12, 1.5, 0.12], [s * 3.1, 0.75, zz]);
          b.box('paint', PAINT.slate, [0.55, 0.08, 0.08], [s * 2.85, 1.45, zz]);
        }
        b.box('dark', '#0c0f13', [0.04, 0.34, 1.6], [s * 2.6, 1.22, 0]);
        b.body(PAINT.slate, [0.5, 0.3, 1.7], [s * 3.1, 0.2, 0], 0.04);
        b.box('fabric', '#a8476f', [0.4, 0.12, 1.5], [s * 3.1, 0.38, 0]);
      }
      for (const z of lanes)
        for (const s of [-1, 1]) {
          const path: V3[] = [
            [s * 2.6, 1.22, z],
            [s * 3.0, 1.3, z],
            ...arcZ(z, s * 3.1, 1.22, 0.08, PI / 2, s > 0 ? 0 : PI),
            [s * 3.18, 0.4, z],
          ];
          b.ribbon('tape', '#b8517f', s < 0 ? [...path].reverse() : path, 0.26, 'z');
        }
      b.panel(3.0, 1.3, 0.1);
    }),
    moving: [
      moving(
        chambers.map((x): V3 => [x, 2.31, 0.3]),
        { kind: 'spin', axis: 'y', speed: 9 },
        (b) => {
          for (const k of range(3))
            b.box('metal', '#e0e6ec', [0.74, 0.02, 0.13], [0, 0, 0], [0.3, (k * PI) / 3, 0]);
          b.cyl('dark', DARK, 0.1, 0.06, [0, 0, 0], 'y', 12);
        },
        { jitter: 0.2 },
      ),
      moving(
        [
          [-3.1, 1.22, 0],
          [3.1, 1.22, 0],
        ],
        { kind: 'spin', axis: 'z', speed: -rollerSpeed(WEB_SPEED.tape, 0.075) },
        (b) => {
          b.cyl('metal', '#d6dde4', 0.075, 1.8, [0, 0, 0], 'z', 16);
          b.box('dark', IRON, [0.152, 0.02, 1.75], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}
