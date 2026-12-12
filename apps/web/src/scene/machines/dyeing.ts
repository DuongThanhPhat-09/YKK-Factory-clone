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
const DYED = '#b8517f';

/**
 * Batch dyeing vessel with a transfer trolley: it lifts a beam of woven tape off the incoming stand and carries it
 * onto the vessel axis, the beam is pushed in along the rails, the lid closes, the liquor is circulated, the lid
 * opens, the dyed beam comes back out onto the trolley, and the trolley sets it down on the outgoing stand and runs
 * back empty. Every step is a share of the job the server reports, so the machine stops wherever the job stops.
 */
export const DYE = {
  /** Vessel axis. */
  y: 1.7,
  z: -0.35,
  r: 0.92,
  /** Shell from the dished end to the door flange. */
  back: -2.0,
  front: 0.5,
  /** Beam: wound radius, length, and its middle inside the vessel and on the loading table. */
  beam: 0.45,
  length: 1.5,
  inside: -0.8,
  outside: 1.55,
  /** Lanes of the loading area, across: incoming, vessel axis, outgoing. */
  lanes: [-1.45, -0.35, 0.75] as const,
  /** Trolley: how far it lifts a beam off its stand, and how far it drops to run back under one. */
  lift: 0.06,
  under: -0.22,
  /** Lid hinge and how far it opens, in radians. */
  hinge: [0.66, 2.74] as [number, number],
  open: 1.75,
  /** Shares of the job: beam in, lid shut, liquor circulating, lid open, beam out, trolley back. */
  at: {
    cross: [0.02, 0.06],
    push: [0.07, 0.13],
    shut: [0.13, 0.17],
    run: [0.18, 0.72],
    lift: [0.73, 0.77],
    pull: [0.77, 0.83],
    out: [0.845, 0.89],
    back: [0.915, 0.995],
  },
} as const;

/** Wound beam of tape on its perforated core, with axle stubs, drawn around its middle. */
function beam(b: Builder, color: string): void {
  const { beam: r, length: l } = DYE;
  b.cyl('fabric', color, r, l, [0, 0, 0], 'x', 30);
  for (const s of [-1, 1]) {
    b.cyl('metal', '#aab4bf', r + 0.04, 0.03, [(s * (l + 0.03)) / 2, 0, 0], 'x', 30);
    b.cyl('metal', '#8e99a6', 0.11, 0.18, [s * (l / 2 + 0.1), 0, 0], 'x', 14);
    b.fine(() => {
      for (const k of range(4))
        b.box('dark', '#59636f', [0.012, r * 1.9, 0.05], [(s * (l + 0.07)) / 2, 0, 0], [(k * PI) / 4, 0, 0]);
    });
  }
}

export function dyeing(): MachineModel {
  const { y, z, r, back, front, lanes, hinge } = DYE;
  const mid = (back + front) / 2;
  const len = front - back;
  const t = DYE.at;
  const dx = DYE.outside - DYE.inside;
  /** Flange of the beam, and the top of rails at `railZ` either side of the axis that carry it. */
  const flange = DYE.beam + 0.04;
  const railZ = 0.28;
  const rail = y - Math.sqrt(flange * flange - railZ * railZ);
  /** Stands hold the beam by its axle stubs, at either end of the trolley. */
  const stands = [DYE.outside - 0.87, DYE.outside + 0.87];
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
  /** Needles: at the stop with the vessel open, up while it runs. */
  const needle = (high: number): Keyframe[] => [
    { t: 0, angle: 2.1 },
    { t: t.run[0], angle: 2.1 },
    { t: t.run[0] + 0.12, angle: high },
    { t: t.run[1] - 0.06, angle: high },
    { t: t.run[1], angle: 2.1 },
    { t: 1, angle: 2.1 },
  ];
  const gauges: V3[] = [
    [-1.5, y + 0.42, z + r + 0.16],
    [-1.1, y + 0.42, z + r + 0.16],
  ];
  return {
    beacon: [2.3, 2.95, 1.55],
    progress: { pos: [-0.25, 1.05, 1.62], height: 0.95 },
    ports: {
      input: port([DYE.outside, y, lanes[0]], [0, 0, 1]),
      // at the door, where the beam goes in and comes out
      process: [front + 0.1, y, z],
      output: port([DYE.outside, y, lanes[2]], [0, 0, 1]),
    },
    fixed: build((b) => {
      b.box('dark', '#59636f', [5.0, 0.1, 3.9], [0, 0.05, 0]);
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
      b.pump(0.25, 0.45, 1.15, 0.8);
      b.pipe(
        '#2f74a8',
        0.075,
        [
          [0.62, 0.45, 1.15],
          [0.62, 0.45, 0.6],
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
          [-0.17, 0.3, 1.15],
          [-0.17, 0.45, 1.15],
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
      // ---- loading area: a stand for the axle at each end of both lanes, and the track of the trolley between them
      for (const zz of [lanes[0], lanes[2]])
        for (const x of stands) {
          b.box('paint', PAINT.yellow, [0.1, y - 0.2, 0.16], [x, (y - 0.2) / 2 + 0.05, zz]);
          b.box('paint', PAINT.yellow, [0.26, 0.04, 0.42], [x, 0.12, zz]);
          // cradle: the axle lies between two cheeks
          b.box('dark', '#39424d', [0.12, 0.05, 0.3], [x, y - 0.135, zz]);
          for (const s of [-1, 1]) b.box('dark', '#39424d', [0.12, 0.12, 0.05], [x, y - 0.06, zz + s * 0.14]);
        }
      const track = lanes[2] - lanes[0] + 0.9;
      const trackZ = (lanes[0] + lanes[2]) / 2;
      for (const x of [1.05, 2.05]) {
        b.box('paint', PAINT.slate, [0.14, 0.14, track], [x, deck - 0.1, trackZ]);
        b.box('metal', STEEL, [0.05, 0.03, track], [x, deck - 0.015, trackZ]);
        for (const zz of [-1, 0, 1])
          b.box(
            'paint',
            PAINT.slate,
            [0.12, deck - 0.25, 0.12],
            [x, (deck - 0.05) / 2, trackZ + zz * (track / 2 - 0.1)],
          );
      }
      b.motor(1.55, deck - 0.12, lanes[2] + 0.5, 'x', 0.5);
      b.box('dark', '#39424d', [0.06, 0.04, track - 0.1], [1.55, deck - 0.06, trackZ]);
      b.fine(() => {
        for (const zz of [lanes[0], lanes[2]]) b.hazard([1.6, 0.02, 0.12], [DYE.outside, 0.11, zz + 0.62]);
        b.dragChain([2.42, deck - 0.05, lanes[0] + 0.3], 1.4, 0.08, 'z', 0.08);
      });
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
      keyed(
        [DYE.outside, rail, z],
        'x',
        [
          { t: 0, at: [0, 0, lanes[0] - z] },
          { t: t.cross[0], at: [0, DYE.lift, lanes[0] - z] },
          { t: t.cross[1], at: [0, DYE.lift, 0] },
          { t: t.push[0], at: [0, 0, 0] },
          { t: t.pull[1], at: [0, 0, 0] },
          { t: t.out[0], at: [0, DYE.lift, 0] },
          { t: t.out[1], at: [0, DYE.lift, lanes[2] - z] },
          { t: t.back[0] - 0.015, at: [0, 0, lanes[2] - z] },
          { t: t.back[0], at: [0, DYE.under, lanes[2] - z] },
          { t: t.back[1], at: [0, DYE.under, lanes[0] - z] },
          { t: 1, at: [0, 0, lanes[0] - z] },
        ],
        (b) => {
          for (const s of [-1, 1]) b.box('metal', STEEL, [1.6, 0.06, 0.06], [0, -0.03, s * railZ]);
          for (const x of [-0.45, 0.45]) {
            b.box('paint', PAINT.orange, [0.1, 0.08, 0.62], [x, -0.1, 0]);
            b.cyl('metal', CHROME, 0.05, 0.46, [x, -0.36, 0], 'y', 14);
          }
          // pusher that takes the beam in and out
          b.body(PAINT.slate, [0.16, 0.12, 0.2], [0.72, -0.08, 0], 0.02);
        },
      ),
      // the beam of woven tape: across onto the axis, in, and left inside for the run
      keyed(
        [DYE.inside, y, z],
        'x',
        [
          { t: 0, at: [dx, 0, lanes[0] - z] },
          { t: t.cross[0], at: [dx, DYE.lift, lanes[0] - z] },
          { t: t.cross[1], at: [dx, DYE.lift, 0] },
          { t: t.push[0], at: [dx, 0, 0] },
          { t: t.push[1], at: [0, 0, 0] },
          { t: 0.5, at: [0, 0, 0], show: false },
          { t: 1, show: false },
        ],
        (b) => beam(b, GREIGE),
        { material: true },
      ),
      // the same beam dyed: out, and across to the outgoing lane
      keyed(
        [DYE.inside, y, z],
        'x',
        [
          { t: 0, show: false },
          { t: 0.5, at: [0, 0, 0] },
          { t: t.pull[0], at: [0, 0, 0] },
          { t: t.pull[1], at: [dx, 0, 0] },
          { t: t.out[0], at: [dx, DYE.lift, 0] },
          { t: t.out[1], at: [dx, DYE.lift, lanes[2] - z] },
          { t: t.back[0] - 0.015, at: [dx, 0, lanes[2] - z] },
          { t: 1, at: [dx, 0, lanes[2] - z] },
        ],
        (b) => beam(b, DYED),
        { material: true },
      ),
      // circulation pump coupling and agitator: only while the liquor circulates
      turning([0.25 - 0.32 * 0.8, 0.45, 1.15], 'x', 25, [t.run[0], t.run[1]], (b) =>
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
