import { arcZ, type Builder, range, type V3 } from '../kit';
import { sliderPiece } from './slider';
import { type Key, PRESS, rollerSpeed } from './motion';
import { WEB_SPEED } from '../materials/surfaces';
import type { Gate } from './quality';
import {
  build,
  CHROME,
  DARK,
  IRON,
  keyed,
  type Keyframe,
  lengthOf,
  loose,
  type MachineModel,
  moving,
  PAINT,
  PI,
  port,
  press,
  STEEL,
  stepped,
  turning,
} from './types';

/* Conceptual equipment for inspection, sorting and packing. See the note in weaving.ts. */

export const carton = (b: Builder, label = true) => {
  b.box('cardboard', '#b88a56', [0.5, 0.36, 0.42], [0, 0.18, 0]);
  b.box('paint', '#e0cda4', [0.505, 0.006, 0.07], [0, 0.362, 0]);
  if (label) b.box('paint', '#f3f5f7', [0.18, 0.12, 0.006], [0.08, 0.2, 0.212]);
};

/**
 * Hood over the end of a conveyor, with strip curtains: what is carried comes from, or goes on to, somewhere else.
 * `at` is the middle of the belt surface under it.
 */
function hood(b: Builder, at: V3, length: number, height: number, width = 0.7): void {
  const [x, y, z] = at;
  for (const s of [-1, 1]) {
    b.box(
      'paint',
      PAINT.slate,
      [length, height + 0.1, 0.03],
      [x, y + height / 2 - 0.05, z + (s * width) / 2],
    );
    b.box(
      'dark',
      '#151b22',
      [0.008, height - 0.01, width - 0.03],
      [x + s * (length / 2 - 0.02), y + height / 2, z],
    );
    b.fine(() => {
      for (const k of range(4))
        b.box(
          'dark',
          '#2f3945',
          [0.004, height - 0.02, 0.012],
          [x + s * (length / 2 - 0.013), y + height / 2, z - width / 2 + ((k + 1) * width) / 5],
        );
    });
  }
  b.box('paint', PAINT.slate, [length, 0.04, width + 0.03], [x, y + height + 0.02, z]);
  b.hazard([length * 0.9, 0.06, 0.008], [x, y + height - 0.06, z + width / 2 + 0.02]);
}

/** Open carton on its way to the packing head; at the sealer its flaps are folded down by `cartonFlap`. */
const BOARD = '#b88a56';
const TOP_TILT = 0.5;
const cartonBase = (b: Builder) => b.box('cardboard', BOARD, [0.5, 0.02, 0.42], [0, 0.01, 0]);
const cartonSide = (b: Builder, z = 0) => b.box('cardboard', BOARD, [0.5, 0.36, 0.015], [0, 0.18, z]);
const cartonEnd = (b: Builder, x = 0) => b.box('cardboard', BOARD, [0.015, 0.36, 0.42], [x, 0.18, 0]);
/** Flap on the long side `s`, about its crease. */
const cartonTop = (b: Builder, s: number, y = 0, z = 0) =>
  b.box(
    'cardboard',
    '#a67a48',
    [0.5, 0.012, 0.16],
    [0, y - Math.sin(TOP_TILT) * 0.08, z + s * Math.cos(TOP_TILT) * 0.08],
    [s * TOP_TILT, 0, 0],
  );
const openCarton = (b: Builder, filled: boolean, flaps = true) => {
  cartonBase(b);
  for (const s of [-1, 1]) {
    cartonSide(b, s * 0.2);
    cartonEnd(b, s * 0.2425);
    if (flaps) cartonTop(b, s, 0.36, s * 0.2);
  }
  if (filled) b.body('#c7d6e2', [0.28, 0.07, 0.34], [0, 0.075, 0], 0.03);
};

/**
 * Forming of a carton: the head takes a flat blank off the stack, carries it across and sets it down on the belt,
 * and holds it while the sides fold up round it. Then it lifts out, and the belt takes the carton on.
 */
export const FORM = {
  grip: 0.1,
  lift: 0.2,
  over: 0.36,
  set: 0.46,
  folded: 0.64,
  clear: 0.75,
  /** Height of the sides. */
  side: 0.36,
} as const;

/** The parts of a carton blank that is lifted off a stack at `stack`, set down at `at`, and folded up there. */
function cartonBlank(at: V3, stack: V3, pitch: number) {
  const from: V3 = [stack[0] - at[0], stack[1] - at[1], stack[2] - at[2]];
  const hop = 0.2;
  /** A part that lies flat by `flat` about its crease until the blank is on the belt. */
  const keys = (flat: number): Keyframe[] => [
    { t: 0, at: from, angle: flat },
    { t: FORM.grip, at: from, angle: flat },
    { t: FORM.lift, at: [from[0], from[1] + hop, from[2]], angle: flat },
    { t: FORM.over, at: [0, from[1] + hop, 0], angle: flat },
    { t: FORM.set, angle: flat },
    { t: FORM.folded, angle: 0 },
    { t: PRESS.feed, angle: 0 },
    { t: 1, at: [pitch, 0, 0], angle: 0 },
  ];
  const material = true;
  return [
    keyed(at, 'x', keys(0), (b) => cartonBase(b), { material }),
    ...([-1, 1] as const).flatMap((s) => [
      keyed([at[0], at[1], at[2] + s * 0.2], 'x', keys((s * PI) / 2), (b) => cartonSide(b), { material }),
      keyed([at[0] + s * 0.2425, at[1], at[2]], 'z', keys((-s * PI) / 2), (b) => cartonEnd(b), { material }),
      // the flap hangs on the top edge of its side; flat on the stack, and turned down a little once it stands
      keyed([at[0], at[1], at[2] + s * 0.2], 'x', keys((s * PI) / 2), (b) => cartonTop(b, s), {
        material,
        arm: { to: [0, FORM.side, 0], ratio: -TOP_TILT / (PI / 2) },
      }),
    ]),
  ];
}

/** How far a carton flap stands open, about its hinge on the top edge. */
export const FLAP_OPEN = 2.3;
/** Shares of the packing cycle in which the flaps fold down, and the carton moves on under the tape head. */
export const SEAL = { fold: [0.06, 0.3], out: [0.76, 1] } as const;

/**
 * One long flap of the carton at the sealer, hinged on the top edge at side `s` of the carton. It folds down while the
 * carton stands under the head, then goes on with it; the next carton arrives with its flaps up.
 */
function cartonFlap(at: V3, s: -1 | 1, pitch: number) {
  return keyed(
    [at[0], at[1] + 0.36, at[2] + s * 0.205],
    'x',
    [
      { t: 0, angle: s * FLAP_OPEN },
      { t: SEAL.fold[0], angle: s * FLAP_OPEN },
      { t: SEAL.fold[1], angle: 0 },
      { t: SEAL.out[0], angle: 0 },
      { t: SEAL.out[1], at: [pitch, 0, 0], angle: 0 },
    ],
    (b) => {
      b.box('cardboard', '#a67a48', [0.5, 0.012, 0.2], [0, 0.006, -s * 0.1]);
      // tape across the seam, laid by the head as the carton leaves
      if (s > 0) b.box('paint', '#e0cda4', [0.505, 0.004, 0.035], [0, 0.014, -0.195]);
    },
  );
}

/**
 * Marking of faults on a web: where the head stands along the table and across, and how far it comes down. A web is
 * not cut when a fault is found; the place is marked, and the mark is wound up with the web.
 */
export const MARK = {
  x: 0.78,
  z: 0.36,
  stroke: 0.1,
  places: 7,
  /** Share of a place in which the head comes down; the mark is there from then on. */
  down: 0.16,
} as const;
/** Which way a web runs out: over the last roller, up to the reel, and round it until the next turn covers it. */
export const markPath = (): V3[] => {
  const lift = 0.004;
  return [
    [MARK.x, 1.04 + lift, MARK.z],
    ...arcZ(MARK.z, 1.15, 1.1, 0.06 - lift, PI * 1.5, PI * 2, 5),
    ...arcZ(MARK.z, 1.72, 1.5, 0.3 + lift, PI * 0.9, -PI * 1.1, 24),
  ];
};
/**
 * Web inspection: tape or chain crosses a lit table under a scanning camera. When the simulation has counted rejects, a
 * head marks the place on the web: tape gets a flag from a roll of labels, plastic chain is marked by a pen, metal
 * chain gets a clip.
 */
export function webInspection(surface: 'tape' | 'chain' | 'chainMetal', color: string): MachineModel {
  const lanes = [-0.36, 0, 0.36];
  const path = markPath();
  const pitch = lengthOf(path) / MARK.places;
  const bad = { lag: 0, bad: true };
  const tint = { tape: '#d8322b', chain: '#f2c230', chainMetal: '#e8622a' }[surface];
  return {
    beacon: [1.95, 2.45, -1.05],
    rejects: true,
    slot: pitch / WEB_SPEED[surface],
    phases: [{ from: 0, phase: 'QUALITY_CHECK' }],
    ports: {
      input: port([-1.2, 1.15, lanes[2]!], [1, 0, 0]),
      process: [0, 1.04, lanes[2]!],
      output: port([1.2, 1.15, lanes[2]!], [1, 0, 0]),
    },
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
      b.panel(0.4, 1.22, 0.05);
      // marking head: a bracket from the edge of the table, and the cylinder over the web
      b.box('metal', IRON, [0.06, 0.5, 0.06], [MARK.x, 1.23, 0.7]);
      b.box('metal', IRON, [0.05, 0.05, 0.36], [MARK.x, 1.46, 0.54]);
      b.body(PAINT.orange, [0.1, 0.16, 0.1], [MARK.x, 1.36, MARK.z], 0.015);
      if (surface === 'tape') {
        // roll of labels beside it
        b.cyl('fabric', tint, 0.075, 0.05, [MARK.x + 0.14, 1.38, MARK.z], 'z', 18);
        b.cyl('dark', DARK, 0.025, 0.1, [MARK.x + 0.14, 1.38, MARK.z], 'z', 10);
        b.box('metal', IRON, [0.16, 0.02, 0.03], [MARK.x + 0.08, 1.46, MARK.z + 0.06]);
      } else if (surface === 'chainMetal') {
        // magazine of clips
        b.box('metal', STEEL, [0.06, 0.06, 0.24], [MARK.x, 1.31, MARK.z - 0.15], [-0.35, 0, 0]);
      } else b.cyl('paint', tint, 0.03, 0.1, [MARK.x + 0.08, 1.42, MARK.z], 'y', 12);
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
        { kind: 'spin', axis: 'z', speed: -rollerSpeed(WEB_SPEED[surface], 0.29) },
        (b) => {
          for (const z of lanes) b.reel(color, 0.29, 0.28, [0, 0, z], 'z', '#7d8996');
          b.cyl('metal', IRON, 0.04, 1.78, [0, 0, 0], 'z', 10);
        },
      ),
      moving(
        [
          [-1.15, 1.1, 0],
          [1.15, 1.1, 0],
        ],
        { kind: 'spin', axis: 'z', speed: rollerSpeed(WEB_SPEED[surface], 0.056) },
        (b) => {
          b.cyl('metal', CHROME, 0.056, 1.3, [0, 0, 0], 'z', 14);
          b.box('dark', IRON, [0.114, 0.015, 1.25], [0, 0, 0]);
        },
      ),
      keyed(
        [MARK.x, 1.046 + MARK.stroke, MARK.z],
        'y',
        [
          { t: 0 },
          { t: MARK.down, at: [0, -MARK.stroke, 0] },
          { t: MARK.down + 0.04, at: [0, -MARK.stroke, 0] },
          { t: 0.45 },
          { t: 1 },
        ],
        (b) => {
          b.cyl('metal', CHROME, 0.016, 0.2, [0, 0.14, 0], 'y', 10);
          if (surface === 'tape') b.cyl('dark', DARK, 0.03, 0.09, [0, 0.031, 0], 'z', 14);
          else if (surface === 'chainMetal') b.box('dark', DARK, [0.06, 0.05, 0.1], [0, 0.026, 0]);
          else b.cone('dark', DARK, 0.024, 0.008, 0.06, [0, 0.03, 0], 12);
        },
        { gate: bad },
      ),
    ],
    flows: [
      {
        path,
        count: MARK.places,
        speed: 0,
        marks: { from: MARK.down * pitch },
        parts: loose((b) => {
          if (surface === 'tape') b.box('fabric', tint, [0.05, 0.005, 0.2], [0, 0.002, 0.02]);
          else if (surface === 'chainMetal') b.box('paint', tint, [0.03, 0.014, 0.12], [0, 0.006, 0]);
          else b.box('paint', tint, [0.035, 0.004, 0.14], [0, 0.001, 0]);
        }),
      },
    ],
  };
}

/**
 * Sorting line, in metres along the belt. Items lie `gap` apart; in each cycle the belt moves three of them on, and
 * the bins are placed so that every third item stops exactly in front of each pusher.
 */
export const SORT = {
  bins: [-1.6, 0.2, 2.0],
  gap: 0.45,
  step: 1.35,
  /** Shares of the cycle: pushers out, items down the chutes, pushers back, belt on. */
  push: [0.05, 0.2] as [number, number],
  fall: 0.4,
  back: 0.36,
  feed: [0.42, 1] as [number, number],
  /** Stroke of the pushers: from the middle of the belt to the top of a chute. */
  stroke: 0.42,
  /** Bags only: where rejects leave the belt, the length of the sweep arm, and how far it swings, from and to. */
  reject: { x: -0.7, arm: 0.82, swing: [-0.33, 0.265] as [number, number] },
} as const;

/**
 * Sorting conveyor: a feeder above the belt sets three items down under its scanner, the belt takes them on, and a
 * pusher at each bin sends its own item down the chute while the belt stands still. Nothing passes the last bin.
 * Bags are inspected as well: when the simulation has counted rejects, an arm hung over the belt sweeps the one below it
 * into a red bin, and the last pusher finds nothing to push later on.
 */
export function sorter(load: 'slider' | 'bag'): MachineModel {
  const { step, push, fall, back, feed, stroke, gap } = SORT;
  const bins = [...SORT.bins];
  const z = -0.6;
  const belt = 0.95;
  /** Where the belt stops items that have just been set down: one step before the first pusher, and two between. */
  const drops = range(3).map((i) => bins[0]! - step + i * gap);
  /** Items on their way to the second and third bin. */
  const riding = [drops[1]! + step, drops[2]! + step, drops[2]! + 2 * step];
  const inspects = load === 'bag';
  const { reject } = SORT;
  const item = (b: Builder) => {
    if (load === 'slider') sliderPiece(b);
    else {
      b.body('#c7d6e2', [0.3, 0.07, 0.4], [0, 0.035, 0], 0.03, 'paint');
      b.box('paint', '#f3f5f7', [0.12, 0.005, 0.16], [0.04, 0.072, 0]);
    }
  };
  const y = load === 'slider' ? belt + 0.026 : belt + 0.002;
  /** Face of a pusher at rest, behind the item. */
  const face = z - (load === 'slider' ? 0.07 : 0.215);
  /**
   * The third of the items set down together is the one that can be rejected, when it stops below the arm. After that
   * it is seen at one more stop, and then in front of the last pusher.
   */
  const bad: Gate = { lag: 0, bad: true };
  const good = (lag: number): Gate => ({ lag, bad: false });
  interface Place {
    at: number[];
    gate?: Gate;
  }
  const pushers: Place[] = inspects
    ? [{ at: bins.slice(0, 2) }, { at: [bins[2]!], gate: good(2) }]
    : [{ at: bins }];
  const rides: Place[] = inspects
    ? [{ at: [riding[0]!] }, { at: [riding[1]!], gate: good(0) }, { at: [riding[2]!], gate: good(1) }]
    : [{ at: riding }];
  const tilt = 0.42;
  /** Rim of the bins, below the end of the chutes, and where an item comes to lie in one. */
  const rim = 0.57;
  const land: V3 = [0, -0.485, 1.45];
  /** Off the belt, down a chute, into the bin. */
  const off: Keyframe[] = [
    { t: 0 },
    { t: push[0] },
    { t: push[1], at: [0, 0, stroke] },
    { t: 0.25, at: [0, -0.03, stroke + 0.12], angle: tilt },
    { t: 0.34, at: [0, -0.29, 1.12], angle: tilt },
    { t: fall, at: land, show: false },
    { t: 1, show: false },
  ];
  /** Height of the shaft the sweep arm hangs from. */
  const pivot = belt + 0.015 + reject.arm;
  /** Rods reach this far back into their cylinders even when they are out. */
  const tail = -1.04;
  return {
    beacon: [3.35, 2.1, -1.2],
    cycles: 4,
    belt: step,
    feed: [...feed],
    ...(inspects ? { rejects: true } : {}),
    phases: [
      { from: 0, phase: 'MATERIAL_LOADING' },
      { from: push[0], phase: inspects ? 'QUALITY_CHECK' : 'PROCESSING' },
      { from: feed[0], phase: 'MATERIAL_POSITIONING' },
    ],
    ports: {
      input: port([drops[1]!, 1.3, z], [0, -1, 0]),
      process: [bins[1]!, belt + 0.05, z + 0.2],
      output: port([bins[1]!, 0.6, 0.75], [0, 0, 1]),
    },
    fixed: build((b) => {
      const ways = [...bins.map((x) => [x, 0.33] as const), ...(inspects ? [[reject.x, 0.24] as const] : [])];
      b.conveyor(
        -3.4,
        3.4,
        z,
        belt,
        0.75,
        undefined,
        1,
        ways.map(([x, w]) => [x - w, x + w] as const).sort((p, q) => p[0] - q[0]),
      );
      bins.forEach((x, i) => {
        b.box('metal', STEEL, [0.62, 0.03, 0.95], [x, 0.76, 0.25], [tilt, 0, 0]);
        for (const s of [-0.31, 0.31])
          b.box('metal', '#9aa5b1', [0.025, 0.14, 0.95], [x + s, 0.82, 0.25], [tilt, 0, 0]);
        // wheeled bin
        const c = ['#2b6cb0', '#1f8a8c', '#c8692a'][i]!;
        for (const [w, d, dx, dz] of [
          [1.1, 0.04, 0, -0.38],
          [1.1, 0.04, 0, 0.38],
          [0.04, 0.8, -0.53, 0],
          [0.04, 0.8, 0.53, 0],
        ] as const)
          b.box('paint', c, [w, rim - 0.17, d], [x + dx, (rim + 0.17) / 2, 0.98 + dz]);
        b.box('paint', c, [1.1, 0.04, 0.8], [x, 0.2, 0.98]);
        // what is in it
        for (const k of range(load === 'slider' ? 22 : 9)) {
          const at: V3 = [
            x + (((k * 0.618) % 1) - 0.5) * 0.8,
            0.385 + (k % 3) * 0.025,
            0.98 + (((k * 0.381) % 1) - 0.5) * 0.5,
          ];
          if (load === 'slider') b.box('metal', '#d6b25a', [0.13, 0.05, 0.1], at, [0.2, k * 1.3, 0.1]);
          else b.body('#c7d6e2', [0.3, 0.07, 0.38], at, 0.03, 'paint', [0.1, k * 0.9, 0.06]);
        }
        b.box('metal', load === 'slider' ? '#b8963f' : '#aebdca', [1.0, 0.2, 0.7], [x, 0.28, 0.98]);
        // the one that came last lies on top, exactly where the next one comes down
        b.placed([x, y + land[1], z + land[2]], 0, item);
        for (const dx of [-0.45, 0.45])
          for (const dz of [-0.3, 0.3])
            b.cyl('dark', '#20262e', 0.07, 0.05, [x + dx, 0.08, 0.98 + dz], 'x', 12);
        b.plate([x, 0.45, 1.385], 0.3);
        // cylinder of the pusher, on a post behind the belt, with its sensor over the belt
        b.body(PAINT.slate, [0.14, 0.14, 0.42], [x, 1.08, -1.21], 0.02);
        b.box('metal', IRON, [0.08, 1.0, 0.08], [x, 0.5, -1.3]);
        b.box('metal', IRON, [0.2, 0.03, 0.2], [x, 0.015, -1.3]);
        b.fine(() => {
          b.box('paint', PAINT.yellow, [0.05, 0.16, 0.05], [x - 0.36, 1.06, z - 0.38]);
          b.box('glow', '#d94a4a', [0.02, 0.02, 0.01], [x - 0.36, 1.1, z - 0.35]);
        });
      });
      if (inspects) {
        // reject station: chute and red bin between the first two, and the gantry the arm hangs from
        const { x } = reject;
        b.box('metal', STEEL, [0.44, 0.03, 0.95], [x, 0.76, 0.25], [tilt, 0, 0]);
        for (const s of [-0.22, 0.22])
          b.box('metal', '#9aa5b1', [0.02, 0.14, 0.95], [x + s, 0.82, 0.25], [tilt, 0, 0]);
        for (const [w, d, dx, dz] of [
          [0.58, 0.03, 0, -0.38],
          [0.58, 0.03, 0, 0.38],
          [0.03, 0.8, -0.28, 0],
          [0.03, 0.8, 0.28, 0],
        ] as const)
          b.box('paint', '#b8352f', [w, rim - 0.17, d], [x + dx, (rim + 0.17) / 2, 0.98 + dz]);
        b.box('paint', '#b8352f', [0.58, 0.04, 0.8], [x, 0.2, 0.98]);
        for (const k of range(3))
          b.body('#c7d6e2', [0.3, 0.07, 0.38], [x, 0.27 + k * 0.07, 0.98], 0.03, 'paint', [0.06, k * 0.2, 0]);
        b.placed([x, y + land[1], z + land[2]], 0, item);
        b.box('metal', IRON, [0.08, 1.95, 0.08], [x, 0.98, -1.16]);
        b.box('metal', IRON, [0.2, 0.03, 0.2], [x, 0.015, -1.16]);
        b.box('metal', IRON, [0.08, 0.08, 0.7], [x, 1.94, -0.85]);
        b.body(PAINT.slate, [0.2, 0.16, 0.16], [x + 0.12, pivot, z], 0.02);
        b.box('metal', IRON, [0.06, 0.2, 0.08], [x + 0.12, 1.88, z]);
      }
      // feeder over the belt: hopper, three spouts, and a scanner at its way out
      const fx = drops[1]!;
      for (const dx of [-0.62, 0.62])
        for (const dz of [-0.5, 0.5]) b.box('metal', STEEL, [0.07, 1.75, 0.07], [fx + dx, 0.88, z + dz]);
      b.body(PAINT.white, [1.4, 0.42, 1.1], [fx, 1.72, z], 0.04);
      b.box('paint', PAINT.blue, [1.42, 0.06, 1.12], [fx, 1.88, z]);
      b.cone('metal', STEEL, 0.62, 0.36, 0.34, [fx, 2.1, z], 28);
      b.ring('metal', CHROME, 0.61, 0.025, [fx, 2.27, z], [PI / 2, 0, 0]);
      for (const x of drops) {
        for (const s of [-1, 1]) {
          b.box('metal', STEEL, [0.015, 0.2, 0.46], [x + s * 0.18, 1.42, z]);
          b.box('metal', STEEL, [0.36, 0.2, 0.015], [x, 1.42, z + s * 0.23]);
        }
      }
      b.box('dark', '#10161e', [0.1, 0.1, 0.8], [fx + 0.68, 1.48, z]);
      b.box('glow', '#d94a4a', [0.02, 0.01, 0.7], [fx + 0.68, 1.425, z]);
      // end of the line
      for (const dz of [-0.5, 0.5]) b.box('metal', STEEL, [0.07, 1.95, 0.07], [2.85, 0.98, z + dz]);
      b.body(PAINT.white, [0.34, 0.28, 1.1], [2.85, 1.95, z], 0.04);
      b.box('glow', '#2aa7c9', [0.03, 0.015, 0.7], [2.85, 1.8, z]);
      b.motor(-3.2, 0.5, z - 0.6, 'x');
      b.cabinet(1.1, -1.26, 0.8, 1.6, 0.36);
      b.panel(3.25, 0.5, 0.3);
    }),
    moving: [
      ...pushers.map(({ at, gate }) =>
        keyed(
          at.map((x): V3 => [x, belt + 0.11, face]),
          'z',
          [{ t: 0 }, { t: push[0] }, { t: push[1], at: [0, 0, stroke] }, { t: back }, { t: 1 }],
          (b) => {
            const rod = face + stroke - tail;
            b.box('paint', PAINT.yellow, [0.42, 0.1, 0.02], [0, 0, -0.01]);
            b.cyl('metal', CHROME, 0.02, rod, [0, 0, -rod / 2], 'z', 10);
          },
          gate ? { gate } : {},
        ),
      ),
      // set down on the belt by the feeder, then taken on
      keyed(
        drops.map((x): V3 => [x, y, z]),
        'x',
        [
          { t: 0, at: [0, 0.62, 0] },
          { t: push[0], at: [0, 0.62, 0] },
          { t: 0.3, at: [0, 0, 0] },
          { t: feed[0], at: [0, 0, 0] },
          { t: feed[1], at: [step, 0, 0] },
        ],
        item,
        { material: true },
      ),
      ...rides.map(({ at, gate }) =>
        keyed(
          at.map((x): V3 => [x, y, z]),
          'x',
          [{ t: 0 }, { t: feed[0] }, { t: feed[1], at: [step, 0, 0] }],
          item,
          { material: true, ...(gate ? { gate } : {}) },
        ),
      ),
      // pushed off the belt, down the chute, and into the bin
      ...[...pushers, ...(inspects ? [{ at: [reject.x], gate: bad }] : [])].map(({ at, gate }) =>
        keyed(
          at.map((x): V3 => [x, y, z]),
          'x',
          off,
          item,
          { material: true, ...(gate ? { gate } : {}) },
        ),
      ),
      // sweep arm of the reject station: hangs behind the bag, swings it off the belt, and goes back
      ...(inspects
        ? [
            keyed(
              [reject.x, pivot, z],
              'x',
              [
                { t: 0, angle: -reject.swing[0] },
                { t: push[0], angle: -reject.swing[0] },
                { t: push[1], angle: -reject.swing[1] },
                { t: back, angle: -reject.swing[0] },
                { t: 1, angle: -reject.swing[0] },
              ],
              (b) => {
                b.cyl('metal', CHROME, 0.03, 0.2, [0.02, 0, 0], 'x', 12);
                b.box('paint', '#b8352f', [0.05, reject.arm - 0.06, 0.03], [0, -(reject.arm - 0.06) / 2, 0]);
                b.box('dark', DARK, [0.34, 0.1, 0.02], [0, -reject.arm + 0.05, 0]);
              },
              { gate: bad },
            ),
          ]
        : []),
    ],
    flows: [],
  };
}

/** Slider mounted on a zipper that lies at the origin. */
const mounted = (b: Builder) => b.box('metal', '#d6b25a', [0.1, 0.05, 0.07], [0, 0.03, 0]);

/**
 * Zipper finishing: chain is cut to length and sliders are mounted by two press heads. All three tools stand over the
 * middle of the belt, and strike while it is still.
 */
export function finishing(): MachineModel {
  const bz = 0.45;
  const heads = [-0.45, 0.75];
  /** Belt pitch: the second head is two places after the first. */
  const pitch = 0.6;
  const start = heads[0]! - pitch;
  /** The cutter comes down between two zippers. */
  const cut = start - pitch / 2;
  /** Top of the zipper on the belt, and the stroke of the mounting heads. */
  const on = 0.957;
  const stroke = 0.2;
  const zip = (b: Builder, slider: boolean) => {
    b.box('fabric', '#8a4168', [0.46, 0.012, 0.22], [0, 0, 0]);
    b.box('metal', '#e1e7ed', [0.46, 0.025, 0.035], [0, 0.008, 0]);
    if (slider) mounted(b);
  };
  return {
    beacon: [2.2, 2.65, -1.15],
    cycles: 5,
    step: pitch,
    belt: pitch,
    ports: {
      input: port([-1.5, 1.25, bz], [1, 0, 0]),
      process: [heads[0]!, on + 0.06, bz],
      output: port([2.1, on, bz], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.conveyor(-2.3, 2.3, 0.45, 0.95, 0.6);
      b.body(PAINT.white, [3.4, 0.85, 1.0], [0, 0.5, -0.65], 0.06);
      b.body('#2f6db0', [3.44, 0.08, 1.04], [0, 0.96, -0.65], 0.03);
      // chain supply and ultrasonic cutter
      for (const s of [-0.3, 0.3]) b.box('paint', PAINT.slate, [0.1, 1.1, 0.06], [-1.9, 1.5, 0.45 + s]);
      b.ribbon(
        'chain',
        '#8a4168',
        [...arcZ(bz, -1.9, 1.95, 0.3, PI * 0.5, 0, 5), [-1.58, 1.4, bz], [-1.6, 1.2, bz]],
        0.24,
        'z',
      );
      b.body(PAINT.slate, [0.24, 1.0, 0.4], [cut, 1.5, -0.1], 0.04);
      b.body(PAINT.slate, [0.24, 0.3, 0.75], [cut, 1.85, 0.3], 0.04);
      b.box('metal', IRON, [0.1, 0.01, 0.34], [cut, 0.952, bz]);
      // feeder: the chain goes in at the top and comes out flat on the belt, one zipper length per cycle
      hood(b, [-1.74, 0.952, bz], 0.56, 0.3, 0.44);
      b.box('dark', '#10161e', [0.03, 0.006, 0.28], [-1.6, 1.294, bz]);
      // slider bowls and mounting stations
      for (const x of heads) {
        // arm over the belt, with the cylinder of the press head
        b.body(PAINT.navy, [0.24, 0.2, 1.2], [x, 1.5, 0.0], 0.04);
        b.cyl('paint', PAINT.slate, 0.1, 0.4, [x, 1.78, bz], 'y', 18);
        b.cyl('metal', STEEL, 0.11, 0.03, [x, 1.985, bz], 'y', 18);
        b.rod('metal', '#d6b25a', 0.025, [x, 1.72, -0.5], [x, 1.2, bz - 0.12], 8);
        b.body(PAINT.navy, [0.55, 0.65, 0.5], [x, 1.3, -0.75], 0.05);
        b.cone('metal', STEEL, 0.3, 0.22, 0.22, [x, 1.75, -0.8], 24);
        b.ring('metal', CHROME, 0.3, 0.025, [x, 1.86, -0.8], [PI / 2, 0, 0]);
      }
      b.body(PAINT.slate, [0.44, 0.55, 0.5], [1.55, 1.3, -0.5], 0.05);
      b.box('glow', '#e6f3ff', [0.3, 0.03, 0.3], [1.55, 1.28, 0.3]);
      b.box('metal', IRON, [0.3, 0.08, 0.7], [1.55, 1.5, 0]);
      b.guard(3.4, 1.25, 1.95, [0, 0, -0.18], 1.0);
      b.panel(1.05, 1.15, 0.05);
    }),
    moving: [
      // the reel lets out one zipper length of chain at a time
      turning([-1.9, 1.95, 0.45], 'z', -pitch / (2 * PI * 0.3), [PRESS.feed, 1], (b) => {
        b.reel('#8a4168', 0.29, 0.34, [0, 0, 0], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.04, 0.7, [0, 0, 0], 'z', 10);
      }),
      press([cut, 0.97, bz], { axis: 'y', stroke: -0.2, guide: 1.7 }, (b) => {
        b.box('metal', CHROME, [0.04, 0.22, 0.3], [0, 0.11, 0]);
        b.box('paint', PAINT.orange, [0.2, 0.16, 0.34], [0, 0.3, 0]);
        b.cyl('metal', CHROME, 0.06, 0.44, [0, 0.6, 0], 'y', 14);
      }),
      press(
        // the top of a slider on the belt
        heads.map((x): V3 => [x, 1.012, bz]),
        { axis: 'y', stroke: -stroke, guide: 1.4 },
        (b) => {
          b.box('dark', DARK, [0.14, 0.1, 0.14], [0, 0.05, 0]);
          b.cyl('metal', CHROME, 0.045, 0.6, [0, 0.4, 0], 'y', 12);
        },
      ),
      // the first head brings a slider down onto the zipper, which takes it along
      keyed(
        [heads[0]!, on + stroke, bz],
        'y',
        [
          { t: 0 },
          { t: PRESS.start },
          { t: PRESS.bottom, at: [0, -stroke, 0] },
          { t: PRESS.feed, at: [0, -stroke, 0] },
          { t: 1, at: [pitch, -stroke, 0] },
        ],
        mounted,
        { material: true },
      ),
      moving(
        [
          [-0.45, 1.84, -0.8],
          [0.75, 1.84, -0.8],
        ],
        { kind: 'swing', axis: 'y', amp: 0.08, hz: 8 },
        (b) => {
          for (const i of range(10))
            b.box(
              'metal',
              '#d6b25a',
              [0.07, 0.05, 0.09],
              [Math.cos(i * 2) * 0.17, 0, Math.sin(i * 2) * 0.17],
              [0, i, 0],
            );
        },
      ),
    ],
    flows: [
      stepped(
        [
          [start - pitch, on, bz],
          [start + pitch * 2, on, bz],
        ],
        3,
        (b) => zip(b, false),
      ),
      // four places with the slider on, the last of them down the end of the belt
      stepped(
        [
          [start + pitch * 2, on, bz],
          [start + pitch * 5.5, on, bz],
          [start + pitch * 5.5 + 0.1, on - 0.283, bz],
        ],
        4,
        (b) => zip(b, true),
      ),
    ],
  };
}

/**
 * Case packer: a gantry takes a bag from the rear belt, lifts it, and lowers it into the carton that has stopped in
 * front of it. Beam, gripper and bag move on the same times, so the bag stays under the gripper.
 */
export function packer(): MachineModel {
  /** Pick and place position, and the two belts. */
  const gx = -0.18;
  const [bagZ, boxZ] = [-0.85, 0.55];
  const across = boxZ - bagZ;
  const [bagY, boxY] = [1.052, 0.752];
  /** Top of a bag on its belt; how far it is lifted; how far down into the carton it goes. */
  const grip = bagY + 0.07;
  const lift = 0.42;
  const drop = boxY + 0.04 - bagY;
  const cartonPitch = 0.82;
  const beam: Key[] = [
    { t: 0.28, at: [0, 0, 0] },
    { t: 0.44, at: [0, 0, across] },
    { t: 0.7, at: [0, 0, across] },
    { t: 0.92, at: [0, 0, 0] },
  ];
  const gripper: Key[] = [
    { t: 0.02, at: [0, lift, 0] },
    { t: 0.12, at: [0, 0, 0] },
    { t: 0.16, at: [0, 0, 0] },
    { t: 0.28, at: [0, lift, 0] },
    { t: 0.44, at: [0, lift, across] },
    { t: 0.55, at: [0, drop, across] },
    { t: 0.6, at: [0, drop, across] },
    { t: 0.7, at: [0, lift, across] },
    { t: 0.92, at: [0, lift, 0] },
  ];
  // It waits for the gripper, goes with it, and leaves with the carton.
  const bag: Key[] = [
    { t: 0.16, at: [0, 0, 0] },
    ...gripper.slice(3, 6),
    { t: 0.76, at: [0, drop, across] },
    { t: 1, at: [cartonPitch, drop, across] },
  ];
  const bagPiece = (b: Builder) => b.body('#c7d6e2', [0.28, 0.07, 0.34], [0, 0.035, 0], 0.03);
  const at = (n: number): V3 => [gx + n * cartonPitch, boxY, boxZ];
  /** Top of the stack of carton blanks. */
  const blanks: V3 = [at(-2)[0], 1.7, -0.9];
  const down = boxY + 0.02 - blanks[1];
  const across2 = boxZ - blanks[2];
  return {
    beacon: [2.2, 2.65, -1.25],
    cycles: 2,
    belt: cartonPitch,
    phases: [
      { from: 0, phase: 'MATERIAL_LOADING' },
      { from: 0.16, phase: 'MATERIAL_POSITIONING' },
      { from: 0.44, phase: 'PROCESSING' },
      { from: PRESS.feed, phase: 'MATERIAL_UNLOADING' },
    ],
    ports: {
      input: port([gx - 1.95, bagY, bagZ], [1, 0, 0]),
      process: [gx, boxY + 0.3, boxZ],
      output: port(at(3), [1, 0, 0]),
    },
    fixed: build((b) => {
      b.conveyor(-2.1, 2.35, boxZ, 0.75, 0.75);
      // bags lie closer together than cartons, so their belt moves less in each cycle
      b.conveyor(-2.2, 0.1, bagZ, 1.05, 0.5, undefined, 1.95 / 4 / cartonPitch);
      // stack of blanks behind the bag belt, and the beam along which the forming head travels
      const [sx, sy, sz] = blanks;
      for (const k of range(14)) {
        const y = sy - 0.02 * k;
        b.box('cardboard', k % 2 ? '#ad8150' : BOARD, [0.5, 0.018, 1.44], [sx, y - 0.009, sz]);
        b.box('cardboard', k % 2 ? '#ad8150' : BOARD, [1.18, 0.018, 0.42], [sx, y - 0.009, sz]);
      }
      b.box('metal', STEEL, [0.6, 0.03, 0.9], [sx, sy - 0.3, sz]);
      for (const x of [-0.26, 0.26])
        b.box('metal', STEEL, [0.05, sy - 0.3, 0.05], [sx + x, (sy - 0.3) / 2, sz - 0.42]);
      for (const z of [-1.5, 1.28]) {
        b.box('metal', STEEL, [0.1, 2.43, 0.1], [sx - 0.45, 1.215, z]);
        b.box('metal', STEEL, [0.5, 0.1, 0.1], [sx - 0.2, 2.36, z]);
      }
      b.box('metal', STEEL, [0.14, 0.14, 2.8], [sx, 2.36, -0.15]);
      hood(b, [-2.12, 1.05, bagZ], 0.36, 0.26, 0.46);
      hood(b, [2.26, 0.75, boxZ], 0.62, 0.5);
      b.body(PAINT.white, [1.1, 1.7, 0.95], [1.65, 0.9, -0.85], 0.06);
      b.body('#2f6db0', [1.14, 0.14, 0.99], [1.65, 1.6, -0.85], 0.03);
      b.screenUnit([1.65, 1.15, -0.33], 0);
      // gantry
      for (const x of [-1.35, 1.0])
        for (const z of [-1.25, 1.2]) {
          b.box('metal', STEEL, [0.1, 2.45, 0.1], [x, 1.22, z]);
          b.box('dark', '#39424d', [0.22, 0.04, 0.22], [x, 0.02, z]);
        }
      for (const x of [-1.35, 1.0]) b.box('metal', STEEL, [0.12, 0.14, 2.6], [x, 2.42, -0.03]);
      for (const z of [-1.25, 1.2]) b.box('metal', STEEL, [2.45, 0.12, 0.1], [-0.18, 2.42, z]);
      for (const z of [1.2]) b.box('glass', '#b9dfee', [2.25, 1.35, 0.012], [-0.18, 1.6, z]);
      // tape sealer on the outfeed
      b.body(PAINT.slate, [0.5, 0.3, 0.85], [1.65, 1.5, 0.55], 0.04);
      for (const z of [0.08, 1.02]) b.box('metal', STEEL, [0.1, 1.5, 0.08], [1.65, 0.75, z]);
      b.panel(0.55, 1.42, 0.05);
      // cables and air to the travelling beam run in an energy chain along the gantry
      b.dragChain([1.0, 2.53, -1.2], 1.1, 0.1, 'z', 0.12);
      b.valveTerminal([1.0, 1.85, 1.26], 5);
      b.fine(() =>
        b.cable('#2f7fd0', 0.01, [
          [1.05, 2.2, 1.26],
          [1.06, 2.45, 1.0],
          [1.0, 2.75, 0.2],
        ]),
      );
      b.cableTray(
        [
          [1.65, 1.75, -1.3],
          [1.65, 2.55, -1.3],
          [1.1, 2.55, -1.3],
        ],
        0.14,
      );
    }),
    moving: [
      // beam travels between the bag belt and the cartons; the gripper stands below it
      moving([gx, 2.28, bagZ], { kind: 'track', keys: beam }, (b) => {
        b.body(PAINT.orange, [2.46, 0.14, 0.26], [0, 0, 0], 0.04);
        for (const x of [-1.17, 1.18]) b.box('dark', DARK, [0.16, 0.06, 0.3], [x, 0.04, 0]);
        b.box('metal', STEEL, [0.3, 0.34, 0.34], [0, -0.02, 0]);
      }),
      moving([gx, grip, bagZ], { kind: 'track', keys: gripper }, (b) => {
        for (const x of [-0.09, 0.09])
          for (const z of [-0.09, 0.09]) b.cone('dark', '#20262e', 0.025, 0.045, 0.08, [x, 0.04, z], 10);
        b.box('dark', '#39424d', [0.3, 0.06, 0.28], [0, 0.11, 0]);
        // the rod runs through the carriage on the beam
        b.cyl('metal', CHROME, 0.06, 1.4, [0, 0.84, 0], 'y', 14);
      }),
      moving([gx, bagY, bagZ], { kind: 'track', keys: bag }, bagPiece, { material: true }),
      // the carton is formed at the head of its belt
      ...cartonBlank(at(-2), [blanks[0], blanks[1] - 0.02, blanks[2]], cartonPitch),
      keyed(
        blanks,
        'y',
        [
          { t: 0, at: [0, 0.2, 0] },
          { t: FORM.grip, at: [0, 0, 0] },
          { t: FORM.lift, at: [0, 0.2, 0] },
          { t: FORM.over, at: [0, 0.2, across2] },
          { t: FORM.set, at: [0, down, across2] },
          { t: FORM.folded, at: [0, down, across2] },
          { t: FORM.clear, at: [0, 0.2, across2] },
          { t: 1, at: [0, 0.2, 0] },
        ],
        (b) => {
          b.box('dark', '#39424d', [0.4, 0.2, 0.32], [0, 0.12, 0]);
          b.box('paint', PAINT.orange, [0.41, 0.04, 0.33], [0, 0.2, 0]);
          b.cyl('metal', CHROME, 0.05, 1.35, [0, 0.89, 0], 'y', 14);
        },
      ),
      keyed(
        [blanks[0], 2.36, blanks[2]],
        'y',
        [
          { t: 0 },
          { t: FORM.lift },
          { t: FORM.over, at: [0, 0, across2] },
          { t: FORM.clear, at: [0, 0, across2] },
          { t: 1 },
        ],
        (b) => b.body(PAINT.orange, [0.3, 0.26, 0.3], [0, 0, 0], 0.03),
      ),
      // flaps of the filled carton under the sealer
      cartonFlap(at(2), -1, cartonPitch),
      cartonFlap(at(2), 1, cartonPitch),
      // tape reel: lets out one carton length of tape while a carton passes under the head
      turning([1.65, 1.72, 0.55], 'z', cartonPitch / (2 * PI * 0.2), [...SEAL.out], (b) =>
        b.reel('#d8c48f', 0.2, 0.1, [0, 0, 0], 'z', '#7d8996'),
      ),
    ],
    flows: [
      stepped([at(-1), at(1)], 2, (b) => openCarton(b, false)),
      stepped([at(1), at(2)], 1, (b) => openCarton(b, true)),
      stepped([at(2), at(3)], 1, (b) => openCarton(b, true, false)),
      stepped(
        [
          [gx - 1.95, bagY, bagZ],
          [gx, bagY, bagZ],
        ],
        4,
        bagPiece,
      ),
    ],
  };
}

/** Labeller: distance between cartons, metres of label web per carton, and the stroke of the tamp. */
export const LABEL = { pitch: 0.9, web: 0.2, stroke: 0.3 } as const;

/**
 * Print-and-apply labeller: cartons stop under the arm, the tamp sets a printed label down on top, and a scanner
 * reads it at the next stop.
 */
export function labeler(): MachineModel {
  const { pitch, web, stroke } = LABEL;
  const [cz, belt] = [0.45, 0.75];
  const at = (n: number): V3 => [n * pitch, belt + 0.002, cz];
  /** Top of a carton on the belt, with a label on it; and the underside of the arm. */
  const face = belt + 0.002 + 0.37;
  const arm = 1.68;
  /** Front of the arm, where the label web runs. */
  const wz = 0.7;
  const unwind: [number, number, number] = [-0.14, 2.06, 0.22];
  const rewind: [number, number, number] = [0.4, 2.0, 0.12];
  const feed: [number, number] = [PRESS.feed, 1];
  return {
    beacon: [1.9, 2.3, -1.05],
    cycles: 3,
    step: web,
    belt: pitch,
    ports: {
      input: port(at(-1), [1, 0, 0]),
      process: [0, face, cz],
      output: port(at(1), [1, 0, 0]),
    },
    fixed: build((b) => {
      b.conveyor(-2.05, 2.05, cz, belt, 0.75);
      hood(b, [-1.8, belt, cz], 0.62, 0.5);
      hood(b, [1.8, belt, cz], 0.62, 0.5);
      // cabinet, and the arm that reaches over the belt
      b.body(PAINT.white, [1.1, 1.75, 0.7], [0, 0.9, -0.85], 0.06);
      b.body(PAINT.teal, [1.14, 0.1, 0.74], [0, 1.5, -0.85], 0.03);
      b.body(PAINT.teal, [0.86, 0.3, 1.5], [0, arm + 0.15, -0.1], 0.04);
      b.body(PAINT.teal, [0.95, 0.5, 0.06], [0.1, 2.05, 0.62], 0.02);
      b.cyl('metal', IRON, 0.08, 0.06, [0, arm, cz], 'y', 16);
      // label web: off the reel, round the peel plate, and up to the take-up
      b.ribbon(
        'tape',
        '#f3f5f7',
        [
          [unwind[0] - unwind[2], unwind[1], wz],
          [unwind[0] - unwind[2], 1.62, wz],
          [-0.28, 1.54, wz],
          [0.16, 1.54, wz],
          [rewind[0] - rewind[2], 1.64, wz],
          [rewind[0] - rewind[2], rewind[1], wz],
        ],
        0.1,
        'z',
      );
      for (const [x, y] of [
        [unwind[0] - unwind[2] + 0.035, 1.62],
        [0.16, 1.575],
      ] as const)
        b.cyl('metal', CHROME, 0.03, 0.2, [x, y, wz], 'z', 12);
      b.box('metal', STEEL, [0.4, 0.02, 0.16], [-0.06, 1.526, wz]);
      b.screenUnit([-1.3, 1.2, -0.7], 0);
      b.cabinet(-1.3, -0.95, 0.7, 1.5, 0.4);
      // scanner arch over the stop after the label
      for (const z of [0.0, 0.9]) b.box('metal', STEEL, [0.07, 1.7, 0.07], [pitch, 0.85, z]);
      b.body(PAINT.white, [0.22, 0.2, 1.0], [pitch, 1.72, cz], 0.04);
      b.box('glow', '#d94a4a', [0.015, 0.01, 0.7], [pitch, 1.615, cz]);
      b.panel(-0.65, 1.15, 0.05);
    }),
    moving: [
      turning([unwind[0], unwind[1], wz], 'z', web / (2 * PI * unwind[2]), feed, (b) =>
        b.reel('#f3f5f7', unwind[2], 0.12, [0, 0, 0], 'z'),
      ),
      turning([rewind[0], rewind[1], wz], 'z', -web / (2 * PI * rewind[2]), feed, (b) =>
        b.reel('#d5dbe1', rewind[2], 0.12, [0, 0, 0], 'z'),
      ),
      press([0, face, cz], { axis: 'y', stroke: -stroke, guide: arm }, (b) => {
        b.box('dark', DARK, [0.22, 0.05, 0.16], [0, 0.025, 0]);
        b.cyl('metal', CHROME, 0.035, 0.8, [0, 0.44, 0], 'y', 10);
      }),
      // the label: on the tamp, then on the carton, which takes it along
      keyed(
        [0, face + stroke, cz],
        'y',
        [
          { t: 0 },
          { t: PRESS.start },
          { t: PRESS.bottom, at: [0, -stroke, 0] },
          { t: PRESS.feed, at: [0, -stroke, 0] },
          { t: 1, at: [pitch, -stroke, 0] },
        ],
        topLabel,
        { material: true },
      ),
    ],
    flows: [
      stepped([at(-2), at(1)], 3, (b) => carton(b, false)),
      stepped([at(1), at(2)], 1, (b) => {
        carton(b, false);
        b.placed([0, 0.37, 0], 0, topLabel);
      }),
    ],
  };
}

/** Printed label lying on a surface at the origin. */
function topLabel(b: Builder): void {
  b.box('paint', '#f7f9fb', [0.2, 0.003, 0.14], [0, -0.0015, 0]);
  for (const i of range(6)) b.box('dark', '#20262e', [0.012, 0.001, 0.07], [-0.07 + i * 0.028, 0.0005, 0.02]);
}
