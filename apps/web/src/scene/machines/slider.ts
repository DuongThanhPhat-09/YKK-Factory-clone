import { type Builder, range, type V3 } from '../kit';
import {
  build,
  CHROME,
  DARK,
  flow,
  IRON,
  keyed,
  type Keyframe,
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
import { PRESS } from './motion';

/* Conceptual equipment for slider manufacturing. See the note in weaving.ts. */

const ALLOY = '#aab4bf';
const GOLD = '#d6b25a';
/** A small part shaped roughly like a zipper slider. */
export const sliderPiece = (b: Builder, color = GOLD) => {
  b.box('metal', color, [0.13, 0.05, 0.1], [0, 0, 0]);
  b.box('metal', color, [0.05, 0.05, 0.05], [-0.02, 0.04, 0]);
  b.box('metal', color, [0.12, 0.015, 0.05], [0.06, 0.065, 0], [0, 0, 0.2]);
};

/** Melting and dosing: hopper, furnace drum and a cooled billet conveyor. */
export function materialPrep(): MachineModel {
  return {
    beacon: [1.55, 2.6, 1.35],
    ports: {
      input: port([0, 3.7, -0.15], [0, -1, 0]),
      process: [-0.2, 1.42, 0.5],
      output: port([1.7, 0.68, 1.05], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.box('dark', '#59636f', [3.6, 0.08, 3.1], [0, 0.04, 0]);
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          b.box('paint', PAINT.slate, [0.16, 2.6, 0.16], [x * 1.1, 1.3, z * 1.05 - 0.15]);
          b.box('dark', '#39424d', [0.34, 0.05, 0.34], [x * 1.1, 0.1, z * 1.05 - 0.15]);
        }
      for (const z of [-1.2, 0.9]) b.box('paint', PAINT.slate, [2.3, 0.14, 0.14], [0, 2.5, z]);
      b.cone('metal', STEEL, 1.0, 0.3, 1.1, [0, 2.45, -0.15], 30);
      b.cyl('metal', STEEL, 1.0, 0.75, [0, 3.35, -0.15], 'y', 32);
      b.ring('paint', PAINT.blue, 1.01, 0.06, [0, 3.72, -0.15], [PI / 2, 0, 0]);
      b.fine(() => b.bolts([0, 2.92, -0.15], 1.02, 16, 'y', 0.03));
      // furnace drum with refractory lining and a glowing charge window
      b.cyl('paint', '#7c8794', 0.56, 2.3, [0, 1.35, -0.15], 'x', 30);
      for (const x of [-0.9, -0.3, 0.3, 0.9])
        b.ring('metal', IRON, 0.57, 0.035, [x, 1.35, -0.15], [0, PI / 2, 0]);
      b.body('#4b5765', [0.8, 0.5, 0.2], [-0.2, 1.4, 0.4], 0.04);
      b.box('glow', '#d9702a', [0.56, 0.2, 0.03], [-0.2, 1.42, 0.5]);
      b.pipe(
        '#c9a227',
        0.05,
        [
          [-1.3, 0.3, -1.2],
          [-1.3, 1.0, -0.9],
          [-0.9, 1.0, -0.5],
        ],
        'paint',
      );
      b.valve([-1.3, 0.65, -1.05], 'y', true, 0.06);
      b.pipe('#9aa5b1', 0.14, [
        [-0.5, 3.6, -0.6],
        [-0.5, 4.0, -0.6],
        [-1.7, 4.0, -0.6],
        [-1.7, 0.2, -0.6],
      ]);
      b.motor(-1.45, 1.35, 0.2, 'x', 1.2);
      b.conveyor(0.15, 1.8, 1.05, 0.62, 0.5);
      b.box('metal', STEEL, [0.5, 0.04, 0.6], [0.15, 0.85, 0.75], [0.5, 0, 0]);
      b.cabinet(-1.35, 1.25, 0.8, 1.8, 0.45);
      b.ladder([1.35, 0.08, -1.0], 3.3, 0.4);
      b.panel(1.6, -0.2, PI / 2);
    }),
    moving: [
      moving([0, 3.6, -0.15], { kind: 'spin', axis: 'y', speed: 1.6 }, (b) => {
        for (const a of [0, PI / 2]) b.box('metal', '#8e99a6', [1.8, 0.07, 0.14], [0, 0, 0], [0, a, 0]);
        b.cyl('metal', '#8e99a6', 0.1, 0.6, [0, 0.1, 0]);
      }),
      moving([1.22, 1.35, -0.15], { kind: 'spin', axis: 'x', speed: 3 }, (b) => {
        b.cyl('metal', '#8e99a6', 0.4, 0.12, [0, 0, 0], 'x', 24);
        for (const k of range(3)) b.box('dark', DARK, [0.14, 0.7, 0.07], [0, 0, 0], [(k * PI) / 3, 0, 0]);
      }),
    ],
    flows: [
      flow(
        [
          [0.2, 0.68, 1.05],
          [1.8, 0.68, 1.05],
        ],
        6,
        0.5,
        (b) => b.cyl('metal', ALLOY, 0.06, 0.24, [0, 0, 0], 'z', 10),
      ),
    ],
  };
}

/** Metres of strip drawn into the forming press per stroke, and the radius of the coil it comes from. */
export const STRIP = { pitch: 0.15, coil: 0.4, roll: 0.06 } as const;

/**
 * Straight-side forming press with strip feed and a die area behind an interlocked guard. Strip, die, ram and crown
 * share one vertical axis; the ram runs on four pillars between the bolster and the crown.
 */
export function formingPress(): MachineModel {
  const [cx, cz] = [0.15, -0.05];
  /** Top of the strip on the lower die, where the stroke ends, and the underside of the crown. */
  const strip = 1.276;
  const crown = 2.925;
  const { pitch } = STRIP;
  const feed: [number, number] = [PRESS.feed, 1];
  /** Parts leave the die down a chute in front, onto the belt. */
  const parts: V3[] = [
    [0.6, 1.06, 0.88],
    [0.6, 0.64, 1.35],
    [1.6, 0.626, 1.35],
  ];
  return {
    beacon: [1.15, 4.1, 0.75],
    cycles: 8,
    belt: (Math.hypot(0.42, 0.47) + Math.hypot(1, 0.014)) / 6,
    ports: {
      input: port([-1.5, 1.45, cz], [1, 0, 0]),
      process: [cx, strip, cz],
      under: true,
      output: port(parts[2]!, [1, 0, 0]),
    },
    fixed: build((b) => {
      b.body(PAINT.navy, [2.6, 0.85, 2.3], [0.1, 0.45, 0], 0.06);
      // columns, crown and tie rods
      for (const x of [-0.75, 1.05])
        for (const z of [-0.65, 0.55]) {
          b.body(PAINT.white, [0.42, 2.2, 0.5], [x, 1.95, z], 0.06);
          b.cyl('metal', IRON, 0.1, 0.18, [x, 3.95, z], 'y', 6);
        }
      b.body(PAINT.white, [2.35, 0.95, 1.8], [0.15, 3.4, -0.05], 0.1);
      b.body(PAINT.blue, [2.39, 0.14, 1.84], [0.15, 3.1, -0.05], 0.03);
      b.plate([0.15, 3.5, 0.86], 0.5);
      // bolster, die set and pillars
      b.box('metal', STEEL, [1.3, 0.14, 1.5], [0.15, 0.95, -0.05]);
      b.body('#5f7486', [0.9, 0.24, 0.8], [cx, 1.14, cz], 0.02, 'metal');
      for (const x of [-0.5, 0.5])
        for (const z of [-0.42, 0.42])
          b.cyl('metal', CHROME, 0.045, crown - 0.98, [cx + x, (crown + 0.98) / 2, cz + z], 'y', 12);
      // gibs between ram and columns
      for (const x of [-0.632, 0.632])
        for (const z of [-0.65, 0.55]) b.box('metal', IRON, [0.11, 1.3, 0.2], [cx + x, 2.3, z]);
      b.fine(() => {
        for (const s of [-1, 1]) b.box('glow', '#dff3ff', [0.04, 0.6, 0.04], [0.15 + s * 0.65, 2.0, 0.6]);
        b.bolts([0.15, 1.02, -0.05], 0.6, 8, 'y', 0.035);
      });
      // strip running through, with straightener
      b.box('metal', '#c8cfd6', [2.5, 0.014, 0.3], [-0.01, strip - 0.007, cz]);
      // the punched strip is chopped up on the far side, and drops into a bin
      b.body(PAINT.slate, [0.28, 0.5, 0.56], [1.35, 1.2, cz], 0.03);
      b.box('dark', '#10161e', [0.006, 0.08, 0.36], [1.208, strip, cz]);
      b.hazard([0.2, 0.06, 0.01], [1.35, 1.36, cz + 0.285]);
      b.box('metal', STEEL, [0.24, 0.02, 0.4], [1.53, 0.78, cz], [0, 0, -0.9]);
      b.body('#5c6672', [0.28, 0.44, 0.6], [1.55, 0.24, cz], 0.02);
      b.box('metal', '#aab4bf', [0.22, 0.02, 0.54], [1.55, 0.46, cz]);
      b.body(PAINT.slate, [0.46, 0.26, 0.62], [-1.12, 0.98, cz], 0.03);
      for (const dz of [-0.28, 0.28]) b.body(PAINT.slate, [0.46, 0.5, 0.06], [-1.12, 1.28, cz + dz], 0.02);
      // decoiler above the straightener: the strip leaves it at the back and comes round into the rollers
      b.body(PAINT.slate, [0.2, 2.4, 0.2], [-1.3, 1.2, cz - 0.5], 0.03);
      b.ribbon(
        'metal',
        '#c8cfd6',
        [
          [-1.7, 2.2, cz],
          [-1.72, 1.75, cz],
          [-1.66, 1.45, cz],
          [-1.5, strip + 0.03, cz],
          [-1.26, strip, cz],
        ],
        0.28,
        'z',
      );
      b.hazard([1.8, 0.12, 0.02], [0.15, 0.82, 1.16]);
      // front guard and light curtain
      b.box('glass', '#b9dfee', [1.3, 1.5, 0.012], [0.15, 1.85, 0.82]);
      for (const x of [-0.5, 0.8]) b.box('metal', STEEL, [0.05, 1.55, 0.05], [x, 1.85, 0.82]);
      for (const x of [-0.82, 1.12]) b.body(PAINT.yellow, [0.1, 1.4, 0.1], [x, 1.8, 0.95], 0.02);
      b.conveyor(0.5, 1.62, 1.35, 0.6, 0.36);
      b.box('metal', STEEL, [0.4, 0.03, 0.6], [0.6, 0.9, 1.12], [0.6, 0, 0]);
      b.cabinet(1.2, -1.25, 0.75, 1.9, 0.45);
      b.panel(-1.3, 1.25, 0);
      // main motor on the crown, belted to the flywheel
      b.motor(0.95, 4.1, -0.62, 'z', 0.85);
      b.cyl('metal', IRON, 0.1, 0.12, [0.95, 4.1, -1.12], 'z', 16);
      // belt: over the top of the flywheel, and back up from its far side
      b.rod('dark', '#20262e', 0.025, [0.95, 4.2, -1.12], [0.25, 4.02, -1.12]);
      b.rod('dark', '#20262e', 0.025, [1.04, 4.06, -1.12], [0.74, 3.22, -1.12]);
      // overload protection and lubrication unit behind the bed, piped up to the ram
      b.hydraulicUnit(-0.5, -1.38, 0.8, 0.32, 0.45);
      b.cable('#20262e', 0.022, [
        [-0.2, 0.62, -1.38],
        [-0.1, 1.1, -1.25],
        [-0.3, 2.9, -1.0],
        [-0.3, 3.1, -0.9],
      ]);
      // clutch and brake valves on the left column, cabling from the cabinet
      b.valveTerminal([-0.75, 2.6, 0.82], 4);
      b.cableTray(
        [
          [1.2, 1.95, -1.5],
          [1.2, 2.95, -1.5],
          [0.2, 2.95, -1.5],
        ],
        0.16,
      );
      // two-hand control
      b.body('#39424d', [0.7, 0.1, 0.2], [-0.35, 0.95, 1.25], 0.03);
      for (const x of [-0.6, -0.1]) b.cyl('paint', '#2f9e6b', 0.05, 0.06, [x, 1.02, 1.25], 'y', 14);
    }),
    moving: [
      press([cx, strip, cz], { axis: 'y', stroke: -0.45, guide: crown }, (b) => {
        b.box('metal', '#5f7486', [0.82, 0.2, 0.72], [0, 0.1, 0]);
        b.body(PAINT.orange, [1.15, 0.6, 1.0], [0, 0.5, 0], 0.05);
        b.hazard([1.1, 0.06, 0.01], [0, 0.26, 0.5]);
        // connecting rod, and bushes on the guide pillars
        b.cyl('metal', STEEL, 0.17, 1.1, [0, 1.32, 0], 'y', 20);
        for (const x of [-0.5, 0.5])
          for (const z of [-0.42, 0.42]) b.cyl('metal', IRON, 0.085, 0.14, [x, 0.84, z], 'y', 14);
      }),
      moving([0.15, 3.4, -1.12], { kind: 'spin', axis: 'z', speed: 6.28 }, (b) => {
        b.cyl('metal', IRON, 0.62, 0.2, [0, 0, 0], 'z', 32);
        b.ring('paint', PAINT.yellow, 0.48, 0.035, [0, 0, -0.11]);
        for (const k of range(4)) b.box('metal', ALLOY, [1.0, 0.1, 0.22], [0, 0, 0], [0, 0, (k * PI) / 4]);
      }),
      // coil and straightener rolls turn by the strip drawn in each stroke, while the ram is up
      turning([-1.3, 2.2, cz], 'z', pitch / (2 * PI * STRIP.coil), feed, (b) => {
        b.reel('#c8cfd6', STRIP.coil, 0.28, [0, 0, 0], 'z', '#5f6b79');
        b.cyl('metal', IRON, 0.05, 0.7, [0, 0, -0.25], 'z', 12);
      }),
      ...[
        { s: 1, y: strip + STRIP.roll, xs: [-0.16, 0, 0.16] },
        { s: -1, y: strip - 0.014 - STRIP.roll, xs: [-0.08, 0.08] },
      ].map(({ s, y, xs }) =>
        turning(
          xs.map((x): V3 => [-1.12 + x, y, cz]),
          'z',
          (s * pitch) / (2 * PI * STRIP.roll),
          feed,
          (b) => {
            b.cyl('metal', CHROME, STRIP.roll, 0.52, [0, 0, 0], 'z', 14);
            b.box('dark', DARK, [STRIP.roll * 2.02, 0.012, 0.5], [0, 0, 0]);
          },
        ),
      ),
    ],
    flows: [
      stepped(parts, 6, (b) => sliderPiece(b, ALLOY)),
      // blanks punched out of the strip
      stepped(
        [
          [cx, strip + 0.001, cz],
          [cx + pitch * 7, strip + 0.001, cz],
        ],
        7,
        (b) => b.box('dark', '#2a313a', [0.09, 0.002, 0.11], [0, 0, 0]),
      ),
    ],
  };
}

/** Where the carriers stand on the surface line, along it: a loading stand, three tanks and an unloading stand. */
export const PLACES = range(5).map((i) => -2.6 + i * 1.25);
/** Heights of a carrier: in a tank or on a stand, and hanging from the hoist. Cycles for one round of the hoist. */
export const HOIST = { down: 1.3, up: 2.35, period: 3 } as const;

/**
 * The round of the hoist: starting from the last tank, it lifts each carrier over to the next place, so that the one
 * it is going to is always empty. Move `n` takes the carrier at place 3 - n to place 4 - n.
 */
export function hoistRound(): { hook: Keyframe[]; carriers: Keyframe[][] } {
  const rise = HOIST.up - HOIST.down;
  const rest: Keyframe = { t: 0, at: [PLACES[3]!, rise, 0] };
  const hook: Keyframe[] = [rest];
  const carriers: Keyframe[][] = range(4).map(() => []);
  /** Barrels turn this often in a round, in steps of a sixth: they have six sides. */
  const turn = (share: number) => (Math.round(share * 10 * 6) / 6) * PI * 2;
  for (const n of range(4)) {
    const from = 3 - n;
    const [x0, x1] = [PLACES[from]!, PLACES[from + 1]!];
    const t = (u: number) => (n + u) / 4;
    // Down to the carrier, up with it, across, down, and up again without it.
    hook.push(
      { t: t(0.03), at: [x0, rise, 0] },
      { t: t(0.16), at: [x0, 0, 0] },
      { t: t(0.2), at: [x0, 0, 0] },
      { t: t(0.36), at: [x0, rise, 0] },
      { t: t(0.52), at: [x1, rise, 0] },
      { t: t(0.68), at: [x1, 0, 0] },
      { t: t(0.72), at: [x1, 0, 0] },
      { t: t(0.84), at: [x1, rise, 0] },
    );
    // It turns while it stands in a tank, and is still while the hoist has it.
    const before = from > 0 ? turn(t(0.14)) : 0;
    const after = from < 3 ? turn(1 - t(0.74)) : 0;
    carriers[from] = [
      { t: 0, at: [x0, 0, 0] },
      { t: t(0.14), at: [x0, 0, 0], angle: before },
      { t: t(0.2), at: [x0, 0, 0], angle: before },
      { t: t(0.36), at: [x0, rise, 0], angle: before },
      { t: t(0.52), at: [x1, rise, 0], angle: before },
      { t: t(0.68), at: [x1, 0, 0], angle: before },
      { t: t(0.74), at: [x1, 0, 0], angle: before },
      { t: 1, at: [x1, 0, 0], angle: before + after },
    ];
  }
  hook.push({ ...rest, t: 1 });
  return { hook, carriers };
}

/** Surface finishing: barrels of sliders are carried from tank to tank by a hoist, and turn in the tanks. */
export function surfaceLine(): MachineModel {
  const bath = ['', '#2a5948', '#244e70', '#50562f', ''];
  const z = 0.05;
  const { hook, carriers } = hoistRound();
  const isTank = (i: number) => i > 0 && i < 4;
  return {
    beacon: [3.35, 3.25, -1.2],
    cycles: 1,
    ports: {
      input: port([PLACES[0]!, HOIST.down, z], [1, 0, 0]),
      process: [PLACES[2]!, HOIST.down, z],
      output: port([PLACES[4]!, HOIST.down, z], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.box('dark', '#39424d', [7, 0.1, 2.9], [0, 0.05, 0]);
      PLACES.forEach((x, i) => {
        if (!isTank(i)) {
          // stand: two trestles with cradles for the axle, over a drip tray
          b.body('#4b5765', [1.0, 0.12, 1.6], [x, 0.2, z], 0.03);
          const top = HOIST.down - 0.05;
          for (const dz of [-0.78, 0.78]) {
            for (const dx of [-0.34, 0.34])
              b.rod(
                'paint',
                PAINT.yellow,
                0.04,
                [x + dx, 0.2, z + dz],
                [x + dx * 0.25, top - 0.04, z + dz],
                8,
              );
            b.box('paint', PAINT.yellow, [0.4, 0.06, 0.06], [x, 0.7, z + dz]);
            b.box('paint', PAINT.yellow, [0.3, 0.06, 0.1], [x, top - 0.03, z + dz]);
            for (const s of [-1, 1])
              b.box('dark', '#39424d', [0.04, 0.12, 0.1], [x + s * 0.075, top + 0.03, z + dz]);
          }
          b.hazard([0.9, 0.08, 0.01], [x, 0.22, z + 0.81]);
          return;
        }
        b.body('#7c8794', [1.12, 1.1, 1.7], [x, 0.7, z], 0.05);
        for (const dz of [-0.82, 0.92]) b.box('metal', STEEL, [1.16, 0.08, 0.1], [x, 1.27, dz]);
        for (const dx of [-0.53, 0.53]) b.box('metal', STEEL, [0.1, 0.08, 1.7], [x + dx, 1.27, z]);
        // the bath
        b.box('paint', bath[i]!, [0.98, 0.02, 1.6], [x, 1.255, z]);
        b.box('glass', bath[i]!, [0.98, 0.012, 1.6], [x, 1.278, z]);
        // saddles for the axle on the rim, with the drive that turns the barrel
        for (const dz of [-0.82, 0.92])
          for (const s of [-1, 1]) b.box('dark', '#39424d', [0.04, 0.14, 0.1], [x + s * 0.075, 1.35, dz]);
        b.motor(x - 0.32, 1.45, -0.9, 'z', 0.45);
        b.box('metal', IRON, [0.3, 0.06, 0.16], [x - 0.32, 1.34, -0.88]);
        b.box('paint', PAINT.yellow, [0.4, 0.14, 0.05], [x - 0.16, 1.42, -0.78]);
        b.pipe(
          '#2f74a8',
          0.045,
          [
            [x, 0.35, -0.8],
            [x, 0.35, -1.1],
          ],
          'paint',
        );
        b.fine(() => {
          b.valve([x, 0.35, -0.95], 'z', i % 2 === 0, 0.05);
          b.plate([x, 0.95, 0.91], 0.26);
          b.box('glow', '#2fa37a', [0.05, 0.05, 0.01], [x + 0.35, 0.95, 0.91]);
        });
      });
      const mid = PLACES[2]!;
      b.pipe(
        '#2f74a8',
        0.09,
        [
          [mid - 2, 0.35, -1.15],
          [mid + 2, 0.35, -1.15],
        ],
        'paint',
      );
      // fume hoods behind the tanks
      b.cyl('paint', '#4f6f7f', 0.2, 4.2, [mid, 1.95, -1.25], 'x', 20);
      for (const i of [1, 2, 3])
        b.box('paint', '#4f6f7f', [0.6, 0.3, 0.2], [PLACES[i]! + 0.2, 1.75, -1.15], [-0.3, 0, 0]);
      for (const x of [mid - 1.9, mid + 1.9]) b.box('paint', PAINT.slate, [0.1, 1.8, 0.1], [x, 0.95, -1.25]);
      // hoist gantry
      for (const x of [-3.42, 3.42])
        for (const gz of [-1.3, 1.25]) {
          b.box('paint', PAINT.yellow, [0.16, 3.3, 0.16], [x, 1.65, gz]);
          b.box('dark', '#39424d', [0.34, 0.06, 0.34], [x, 0.1, gz]);
        }
      for (const gz of [-1.3, 1.25]) {
        b.box('paint', PAINT.yellow, [7, 0.24, 0.06], [0, 3.22, gz]);
        for (const y of [3.1, 3.34]) b.box('paint', PAINT.yellow, [7, 0.04, 0.26], [0, y, gz]);
      }
      // walkway in front
      b.screen('#8f9aa6', 6.4, 0.5, [0, 0.16, 1.25], 'y');
      b.panel(3.2, 0.8, PI / 2);
    }),
    moving: [
      // bridge: hangs between the rails, its wheels on their lower flanges
      keyed(
        [0, 3.0, 0.02],
        'x',
        hook.map(({ t, at }) => ({ t, at: [at![0], 0, 0] })),
        (b) => {
          for (const dx of [-0.25, 0.25]) b.body(PAINT.slate, [0.2, 0.22, 2.2], [dx, 0.22, -0.045], 0.04);
          for (const dz of [-0.5, 0.5]) b.box('paint', PAINT.slate, [0.6, 0.18, 0.2], [0, 0.22, dz]);
          for (const x of [-0.26, 0.26])
            for (const s of [-1, 1]) {
              b.cyl('dark', DARK, 0.06, 0.06, [x, 0.18, -0.045 + s * 1.185], 'z', 14);
              b.cyl('metal', IRON, 0.025, 0.16, [x, 0.18, -0.045 + s * 1.12], 'z', 8);
            }
          b.motor(0, 0.46, -0.75, 'x', 0.7);
          // sleeve the mast runs in
          b.box('metal', STEEL, [0.24, 0.34, 0.24], [0, 0.25, 0.03]);
        },
        { period: HOIST.period },
      ),
      // mast with the lifting beam: runs up and down through the bridge
      keyed(
        [0, HOIST.down, z],
        'x',
        hook,
        (b) => {
          b.box('metal', '#aab4bf', [0.14, 2.0, 0.14], [0, 1.5, 0]);
          b.fine(() => b.box('dark', '#39424d', [0.04, 1.9, 0.15], [0, 1.5, 0]));
          b.body(PAINT.yellow, [0.2, 0.14, 1.5], [0, 0.5, 0], 0.03);
          for (const dz of [-0.64, 0.64]) {
            b.box('metal', IRON, [0.05, 0.52, 0.05], [0, 0.2, dz]);
            b.box('metal', IRON, [0.15, 0.04, 0.05], [0, -0.07, dz]);
          }
        },
        { period: HOIST.period },
      ),
      // the four carriers, each from its place to the next: dull to begin with, bright after the second tank
      ...carriers.map((keys, i) =>
        keyed(
          [0, HOIST.down, z],
          'z',
          keys,
          (b) => {
            const load = i < 2 ? ALLOY : GOLD;
            b.cyl('metal', '#6d7986', 0.3, 1.0, [0, 0, 0], 'z', 6);
            for (const dz of [-0.5, 0, 0.5]) b.ring('metal', '#8e99a6', 0.3, 0.03, [0, 0, dz]);
            for (const k of range(6)) {
              const a = (k * PI) / 3 + PI / 6;
              for (const dz of [-0.25, 0.25])
                b.box(
                  'metal',
                  load,
                  [0.012, 0.2, 0.36],
                  [Math.sin(a) * 0.262, Math.cos(a) * 0.262, dz],
                  [0, 0, PI / 2 - a],
                );
            }
            b.cyl('metal', IRON, 0.05, 1.9, [0, 0, 0], 'z', 8);
          },
          { period: HOIST.period },
        ),
      ),
    ],
    flows: [],
  };
}

/** A slider as it is built up: body, then pull tab, then the cap that holds it. Bottom at `pos`. */
const BODY = 0.05;
const sliderBody = (b: Builder, pos: V3 = [0, 0, 0]) => {
  b.box('metal', GOLD, [0.15, 0.03, 0.12], [pos[0], pos[1] + 0.015, pos[2]]);
  b.box('metal', GOLD, [0.06, BODY - 0.03, 0.06], [pos[0], pos[1] + 0.03 + (BODY - 0.03) / 2, pos[2]]);
};
const sliderTab = (b: Builder, pos: V3 = [0, 0, 0]) =>
  b.box('metal', CHROME, [0.17, 0.01, 0.055], [pos[0] + 0.055, pos[1] + 0.005, pos[2]]);
const sliderCap = (b: Builder, pos: V3 = [0, 0, 0]) =>
  b.box('metal', '#8a6426', [0.07, 0.008, 0.065], [pos[0], pos[1] + 0.004, pos[2]]);
const wholeSlider = (b: Builder) => {
  sliderBody(b);
  sliderTab(b, [0, BODY, 0]);
  sliderCap(b, [0, BODY + 0.01, 0]);
};

/**
 * Rotary assembly. Nest by nest, counted from the one that stands empty under the sensor: 1 body in, 2 seated,
 * 3 pull tab in, 4 seated, 5 cap in, 6 pressed, 7 taken off by the arm. The dial turns one nest per cycle.
 */
export const ASSEMBLY = {
  nests: 8,
  /** Radius of the nests, height of the dial, and of the nest floor above the floor. */
  r: 0.85,
  dial: 1.12,
  nest: 1.26,
  /** Stroke of the six heads, and how far above a nest a part waits to be pushed in. */
  stroke: 0.17,
  /** Column of the arm; it swings 45 degrees, from the last nest to the belt. */
  arm: [1.598, 0.237] as [number, number],
  swing: PI / 4,
  belt: { y: 1.2, pitch: 0.25 },
  /** Shares of the cycle: arm down, part gripped, up, over the belt, down, let go, up, back. */
  pick: { down: 0.14, grip: 0.18, up: 0.28, over: 0.48, place: 0.56, drop: 0.6, clear: 0.68, back: 0.92 },
} as const;
/** Direction of nest `k`. The dial turns the way that takes nest k to k + 1. */
const nestAngle = (k: number) => (-k * PI * 2) / ASSEMBLY.nests;
const nestAt = (k: number, r: number = ASSEMBLY.r): [number, number] => [
  Math.cos(nestAngle(k)) * r,
  Math.sin(nestAngle(k)) * r,
];

export function rotaryAssembly(): MachineModel {
  const { r, dial, nest, stroke, arm, swing, belt, pick, nests } = ASSEMBLY;
  const stepAngle = (PI * 2) / nests;
  /** Draws something in nest `k`, in a frame whose x axis points outward. */
  const inNest = (b: Builder, k: number, y: number, f: (inner: Builder) => unknown) =>
    b.placed([nestAt(k)[0], y, nestAt(k)[1]], -nestAngle(k), f);
  /** Feeders: the nest they feed, and the height at which their part lies on what is already there. */
  const feeders = [
    { k: 1, y: nest, f: sliderBody },
    { k: 3, y: nest + BODY, f: sliderTab },
    { k: 5, y: nest + BODY + 0.01, f: sliderCap },
  ];
  const bowls = feeders.map(({ k }): V3 => [nestAt(k, 1.86)[0], 1.4, nestAt(k, 1.86)[1]]);
  const heads = range(6).map((i) => nestAt(i + 1));
  /** Top of the finished part, where the heads meet it. */
  const top = nest + BODY + 0.018;
  /** From the arm to the last nest, and the place on the belt where it sets the part down. */
  const toArm: V3 = [nestAt(7)[0] - arm[0], 0, nestAt(7)[1] - arm[1]];
  const down: V3 = [
    arm[0] + toArm[0] * Math.cos(swing) + toArm[2] * Math.sin(swing),
    belt.y + 0.005,
    arm[1] - toArm[0] * Math.sin(swing) + toArm[2] * Math.cos(swing),
  ];
  const hop = 0.16;
  const low = down[1] - nest;
  const end = down[0] + belt.pitch * 3;
  return {
    beacon: [1.8, 3.1, -1.8],
    cycles: 8,
    belt: belt.pitch,
    ports: {
      input: port([bowls[0]![0], 1.5, bowls[0]![2]], [-1, 0, 1]),
      process: [heads[5]![0], top, heads[5]![1]],
      output: port([end, belt.y, down[2]], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.feet(3.5, 3.5);
      b.body(PAINT.white, [3.8, 0.8, 3.8], [0, 0.52, 0], 0.08);
      b.body(PAINT.blue, [3.84, 0.1, 3.84], [0, 0.94, 0], 0.03);
      b.fine(() =>
        range(3).forEach((i) => b.body('#cfd6dc', [1.0, 0.55, 0.03], [-1.2 + i * 1.2, 0.5, 1.91], 0.01)),
      );
      b.guard(3.7, 1.55, 3.7, [0, 0, 0], 1.0);
      b.cyl('metal', IRON, 0.32, 1.2, [0, 1.5, 0], 'y', 22);
      b.cyl('paint', PAINT.slate, 0.95, 0.14, [0, 2.2, 0], 'y', 30);
      b.fine(() =>
        range(6).forEach((i) => {
          const a = nestAngle(i + 1);
          b.cable(['#2f6db0', '#20262e'][i % 2]!, 0.016, [
            [Math.cos(a) * 0.3, 2.3, Math.sin(a) * 0.3],
            [Math.cos(a) * 0.65, 2.48, Math.sin(a) * 0.65],
            [Math.cos(a) * 0.85, 2.25, Math.sin(a) * 0.85],
          ]);
        }),
      );
      // cylinders of the six heads: light ones that set parts in, heavy ones that press
      heads.forEach(([x, z], i) => {
        const heavy = i % 2 === 1;
        b.body(heavy ? PAINT.slate : '#7d8996', [0.26, 0.5, 0.26], [x, 2.02, z], 0.03);
        if (heavy) b.box('paint', PAINT.orange, [0.27, 0.06, 0.27], [x, 1.9, z]);
      });
      // sensor over the nest that should be empty
      b.box('metal', IRON, [0.06, 0.4, 0.06], [r, 2.0, 0]);
      b.body(DARK, [0.14, 0.22, 0.14], [r, 1.78, 0], 0.02, 'dark');
      b.cyl('glow', '#d94a4a', 0.03, 0.01, [r, 1.665, 0], 'y', 12);
      // bowl feeders, each with a straight track to its nest
      feeders.forEach(({ k, y }, i) => {
        const [x, by, z] = bowls[i]!;
        b.cyl('paint', PAINT.slate, 0.3, 0.28, [x, 1.13, z], 'y', 22);
        b.cone('metal', STEEL, 0.4, 0.3, 0.28, [x, by, z], 28);
        b.ring('metal', CHROME, 0.4, 0.03, [x, by + 0.14, z], [PI / 2, 0, 0]);
        b.ring('metal', CHROME, 0.31, 0.02, [x, by + 0.06, z], [PI / 2, 0, 0]);
        const floor = y + stroke;
        inNest(b, k, floor, (n) => {
          // rails; the part drops between their open ends when the head pushes it
          n.box('metal', ALLOY, [0.5, 0.02, 0.2], [0.4, -0.012, 0]);
          for (const s of [-1, 1]) n.box('metal', STEEL, [0.74, 0.07, 0.015], [0.28, 0.02, s * 0.085]);
          n.box('paint', PAINT.slate, [0.08, floor - 1.0, 0.08], [0.45, -(floor - 1.0) / 2 - 0.02, 0]);
        });
      });
      // pick-and-place arm column
      b.cyl('paint', PAINT.slate, 0.15, 0.2, [arm[0], 1.09, arm[1]], 'y', 20);
      b.cyl('metal', CHROME, 0.07, 0.75, [arm[0], 1.45, arm[1]], 'y', 16);
      // belt out through a curtained opening in the guard, and the tote at its end
      b.conveyor(0.95, 1.94, down[2], belt.y, 0.34);
      b.body(PAINT.slate, [0.1, 0.4, 0.5], [1.85, 1.33, down[2]], 0.02);
      for (const s of [-1, 1])
        b.box('dark', '#10161e', [0.006, 0.28, 0.32], [1.85 + s * 0.052, 1.3, down[2]]);
      b.box('metal', IRON, [0.2, 0.03, 0.4], [2.0, 0.88, down[2]]);
      for (const s of [-1, 1]) {
        b.box('paint', PAINT.teal, [0.24, 0.2, 0.02], [2.02, 1.0, down[2] + s * 0.18]);
        b.box('paint', PAINT.teal, [0.02, 0.2, 0.36], [2.02 + s * 0.11, 1.0, down[2]]);
      }
      for (const i of range(8))
        b.box(
          'metal',
          GOLD,
          [0.14, 0.04, 0.1],
          [
            2.02 + (((i * 0.37) % 1) - 0.5) * 0.06,
            0.93 + (i % 3) * 0.03,
            down[2] + ((i * 0.61) % 1) * 0.24 - 0.12,
          ],
          [0, i, 0.15],
        );
      b.pendant(-1.95, 1.95, 2.3, -0.05, 0);
    }),
    moving: [
      moving([0, dial, 0], { kind: 'dial', axis: 'y', steps: nests }, (b) => {
        b.cyl('metal', '#d6dde4', 1.05, 0.1, [0, 0, 0], 'y', 40);
        for (const k of range(nests))
          inNest(b, k, 0.09, (n) => {
            n.box('dark', '#39424d', [0.26, 0.1, 0.26], [0, 0, 0]);
            for (const s of [-1, 1]) n.box('metal', IRON, [0.16, 0.025, 0.02], [0, 0.06, s * 0.08]);
          });
        b.bolts([0, 0.06, 0], 0.5, 8, 'y', 0.03);
      }),
      press(
        // the top of a part in its nest
        heads.map(([x, z]): V3 => [x, top, z]).reverse(),
        { axis: 'y', stroke: -stroke, guide: 1.77 },
        (b) => {
          b.cyl('dark', DARK, 0.035, 0.14, [0, 0.07, 0], 'y', 10);
          b.box('paint', PAINT.orange, [0.16, 0.08, 0.16], [0, 0.18, 0]);
          b.cyl('metal', CHROME, 0.05, 0.5, [0, 0.47, 0], 'y', 14);
        },
      ),
      // parts waiting under the three light heads: pushed into the nest with the stroke, then carried on by the dial
      ...feeders.map(({ k, y, f }) =>
        keyed(
          [0, 0, 0],
          'y',
          [
            { t: 0, at: [0, stroke, 0] },
            { t: PRESS.start, at: [0, stroke, 0] },
            { t: PRESS.bottom, at: [0, 0, 0] },
            { t: PRESS.feed, at: [0, 0, 0] },
            { t: 1, at: [0, 0, 0], angle: stepAngle },
          ],
          (b) => inNest(b, k, y, (n) => f(n)),
          { material: true },
        ),
      ),
      // what is already in the nests at each stage, turning with the dial
      keyed(
        [0, 0, 0],
        'y',
        [
          { t: 0, angle: 0 },
          { t: PRESS.feed, angle: 0 },
          { t: 1, angle: stepAngle },
        ],
        (b) => {
          for (const k of [2, 3, 4, 5, 6]) inNest(b, k, nest, (n) => sliderBody(n));
          for (const k of [4, 5, 6]) inNest(b, k, nest + BODY, (n) => sliderTab(n));
          inNest(b, 6, nest + BODY + 0.01, (n) => sliderCap(n));
        },
        { material: true },
      ),
      // the arm takes the finished part from the last nest to the belt
      keyed(
        [arm[0], nest, arm[1]],
        'y',
        [
          { t: 0, at: [0, hop, 0] },
          { t: pick.down, at: [0, 0, 0] },
          { t: pick.grip, at: [0, 0, 0] },
          { t: pick.up, at: [0, hop, 0] },
          { t: pick.over, at: [0, hop, 0], angle: swing },
          { t: pick.place, at: [0, low, 0], angle: swing },
          { t: pick.drop, at: [0, low, 0], angle: swing },
          { t: pick.clear, at: [0, hop, 0], angle: swing },
          { t: pick.back, at: [0, hop, 0] },
          { t: 1, at: [0, hop, 0] },
        ],
        (b) => {
          const reach = Math.hypot(toArm[0], toArm[2]);
          b.cyl('paint', PAINT.orange, 0.11, 0.2, [0, 0.36, 0], 'y', 18);
          b.placed([0, 0.4, 0], -Math.atan2(toArm[2], toArm[0]), (n) => {
            n.body(PAINT.orange, [reach + 0.08, 0.09, 0.1], [reach / 2, 0, 0], 0.02);
            n.cyl('metal', CHROME, 0.03, 0.22, [reach, -0.13, 0], 'y', 10);
          });
          // jaws, square to the part
          b.placed([toArm[0], 0.1, toArm[2]], -nestAngle(7), (n) => {
            n.box('dark', DARK, [0.1, 0.06, 0.18], [0, 0.05, 0]);
            for (const s of [-1, 1]) n.box('dark', DARK, [0.06, 0.1, 0.02], [0, -0.01, s * 0.072]);
          });
        },
      ),
      keyed(
        [arm[0], nest, arm[1]],
        'y',
        [
          { t: 0 },
          { t: pick.grip, at: [0, 0, 0] },
          { t: pick.up, at: [0, hop, 0] },
          { t: pick.over, at: [0, hop, 0], angle: swing },
          { t: pick.place, at: [0, low, 0], angle: swing },
          { t: PRESS.feed, at: [0, low, 0], angle: swing },
          { t: 1, at: [belt.pitch, low, 0], angle: swing },
        ],
        (b) => b.placed(toArm, -nestAngle(7), wholeSlider),
        { material: true },
      ),
      moving(
        bowls.map(([x, y, z]): V3 => [x, y + 0.08, z]),
        { kind: 'swing', axis: 'y', amp: 0.05, hz: 8 },
        (b) => {
          for (const i of range(16))
            b.box(
              'metal',
              i % 2 ? GOLD : ALLOY,
              [0.08, 0.05, 0.1],
              [Math.cos(i * 1.9) * (0.1 + (i % 3) * 0.07), 0.08, Math.sin(i * 1.9) * (0.1 + (i % 3) * 0.07)],
              [0, i, i * 0.3],
            );
        },
        { stagger: 1 },
      ),
    ],
    flows: [
      // the queue on each feeder track; the first of them becomes the part under the head
      ...feeders.map(({ k, y, f }) => {
        const [ex, ez] = nestAt(k);
        const [sx, sz] = nestAt(k, 1.42);
        return stepped(
          [
            [sx, y + stroke, sz],
            [ex, y + stroke, ez],
          ],
          3,
          (b) => b.placed([0, 0, 0], -nestAngle(k), (n) => f(n)),
        );
      }),
      stepped(
        [
          [down[0] + belt.pitch, down[1], down[2]],
          [end, down[1], down[2]],
          [end + 0.06, down[1] - Math.sqrt(belt.pitch ** 2 - 0.06 ** 2), down[2]],
        ],
        3,
        wholeSlider,
      ),
    ],
  };
}

/**
 * Vision inspection of loose sliders. A feeder sets one on each place of a glass dial, which turns one place per
 * cycle under three cameras; at the end a pusher sends it down the accept chute. A second pusher, for rejects,
 * stands ready two stations before: rejects are counted by the simulation, not drawn one by one.
 */
export const INSPECT = {
  places: 12,
  at: [0.1, 0] as [number, number],
  y: 1.32,
  r: 0.76,
  /** Place where the accept pusher stands, and the reject one. */
  accept: 7,
  reject: 5,
  /** Stroke of the pusher. */
  push: 0.2,
} as const;
/** Direction of place `k` on the glass dial, counted from the feeder. */
const placeAngle = (k: number) => PI - (k * PI * 2) / INSPECT.places;

export function sliderInspection(): MachineModel {
  const { at: c, y, r, places, accept, reject, push } = INSPECT;
  const stepAngle = (PI * 2) / places;
  const out = (k: number, d: number, h: number): V3 => [
    c[0] + Math.cos(placeAngle(k)) * d,
    h,
    c[1] + Math.sin(placeAngle(k)) * d,
  ];
  /** Top of the glass, and the height of the end of a chute. */
  const glass = y + 0.03;
  const spout = 1.22;
  const tilt = Math.atan2(glass - 0.02 - spout, 0.5);
  const bowl: V3 = [-1.36, 1.5, 0];
  const cameras = [2, 3, 4];
  const bins = [
    { k: accept, color: '#2f9e6b' },
    { k: reject, color: '#b8352f' },
  ];
  /** Offset along the accept chute, outward by `d`. */
  const slide = (d: number, dy: number): V3 => [
    Math.cos(placeAngle(accept)) * d,
    dy,
    Math.sin(placeAngle(accept)) * d,
  ];
  const pusher = (b: Builder, k: number) =>
    b.placed([0, 0, 0], -placeAngle(k), (n) => {
      n.rod('metal', CHROME, 0.022, [0.2, 0, 0], [r - 0.12, 0, 0]);
      n.box('dark', DARK, [0.03, 0.08, 0.12], [r - 0.1, 0, 0]);
    });
  const onGlass = (b: Builder, k: number) =>
    b.placed([Math.cos(placeAngle(k)) * r, glass, Math.sin(placeAngle(k)) * r], -placeAngle(k), wholeSlider);
  return {
    beacon: [1.9, 2.5, -1],
    cycles: places,
    ports: {
      input: port([bowl[0], bowl[1], 0], [1, 0, 0]),
      process: out(cameras[1]!, r, glass),
      output: port(out(accept, 1.4, spout), [1, 0, 0]),
    },
    fixed: build((b) => {
      b.feet(3.6, 1.9);
      b.body(PAINT.white, [3.8, 0.8, 2.2], [0, 0.52, 0], 0.07);
      b.body(PAINT.blue, [3.84, 0.08, 2.24], [0, 0.95, 0], 0.03);
      // pedestal of the dial with its indexing drive
      b.cyl('paint', PAINT.slate, 0.36, 0.12, [c[0], 1.05, c[1]], 'y', 28);
      b.cyl('metal', STEEL, 0.2, 0.24, [c[0], 1.2, c[1]], 'y', 24);
      // feeder bowl, and its track down to the glass
      b.cyl('paint', PAINT.slate, 0.3, 0.4, [bowl[0], 1.19, 0], 'y', 22);
      b.cone('metal', STEEL, 0.43, 0.32, 0.28, bowl, 28);
      b.ring('metal', CHROME, 0.42, 0.03, [bowl[0], bowl[1] + 0.14, 0], [PI / 2, 0, 0]);
      for (const s of [-1, 1])
        b.box('metal', STEEL, [0.34, 0.06, 0.015], [-0.85, 1.44, s * 0.075], [0, 0, -0.42]);
      b.box('metal', ALLOY, [0.3, 0.015, 0.14], [-0.87, 1.415, 0], [0, 0, -0.42]);
      for (const k of cameras) {
        // backlight under the glass, camera above on an arm from the middle
        const p = out(k, r, 1.22);
        b.box('metal', IRON, [0.07, 0.24, 0.07], [p[0], 1.11, p[2]]);
        b.cyl('paint', PAINT.slate, 0.12, 0.05, p, 'y', 20);
        b.cyl('glow', '#e6f3ff', 0.1, 0.01, [p[0], 1.25, p[2]], 'y', 20);
        b.rod('metal', IRON, 0.025, [c[0], 2.1, c[1]], [p[0], 2.1, p[2]]);
        b.body(DARK, [0.16, 0.28, 0.18], [p[0], 2.02, p[2]], 0.02, 'dark');
        b.cyl('metal', '#8e99a6', 0.06, 0.12, [p[0], 1.83, p[2]], 'y', 16);
        b.ring('glow', '#e6f3ff', 0.12, 0.016, [p[0], 1.68, p[2]], [PI / 2, 0, 0]);
        for (const s of [-1, 1])
          b.rod('metal', IRON, 0.008, [p[0] + s * 0.07, 1.9, p[2]], [p[0] + s * 0.115, 1.68, p[2]], 5);
      }
      // bracket from behind the dial: it holds the two pushers in the middle, clear of the hub
      b.box('metal', IRON, [0.1, 1.25, 0.1], [c[0], 1.6, -1.0]);
      b.box('metal', IRON, [0.1, 0.1, 1.05], [c[0], 2.2, -0.5]);
      b.cyl('metal', IRON, 0.05, 0.7, [c[0], 1.85, c[1]], 'y', 14);
      b.cyl('paint', PAINT.slate, 0.14, 0.14, [c[0], 1.5, c[1]], 'y', 18);
      for (const { k, color } of bins) {
        b.rod('paint', PAINT.orange, 0.045, out(k, 0.1, glass + 0.06), out(k, 0.42, glass + 0.06), 14);
        b.rod('metal', IRON, 0.02, out(k, 0.12, 1.5), out(k, 0.12, glass + 0.06), 6);
        // chute off the glass into an open bin
        b.placed(out(k, 1.17, (glass - 0.02 + spout) / 2), -placeAngle(k), (n) => {
          n.box('metal', STEEL, [0.5, 0.015, 0.2], [0, 0, 0], [0, 0, -tilt]);
          for (const s of [-1, 1])
            n.box('metal', STEEL, [0.5, 0.06, 0.015], [0, 0.03, s * 0.1], [0, 0, -tilt]);
        });
        const o = out(k, 1.58, 0);
        b.placed([o[0], 0, o[2]], -placeAngle(k), (n) => {
          for (const s of [-1, 1]) {
            n.box('paint', color, [0.4, 0.2, 0.02], [0, 1.09, s * 0.2]);
            n.box('paint', color, [0.02, 0.2, 0.4], [s * 0.19, 1.09, 0]);
          }
          n.box('dark', '#161a20', [0.38, 0.02, 0.38], [0, 1.0, 0]);
          if (k === accept)
            for (const i of range(14))
              n.box(
                'metal',
                GOLD,
                [0.12, 0.05, 0.08],
                [((i * 0.37) % 1) * 0.24 - 0.12, 1.03 + (i % 3) * 0.02, ((i * 0.61) % 1) * 0.24 - 0.12],
                [0, i, 0.2],
              );
        });
      }
      b.guard(3.7, 1.35, 2.15, [0, 0, 0], 1.0);
      b.rod('metal', '#aeb9c4', 0.035, [1.95, 0.95, 1.1], [1.95, 1.65, 1.1]);
      b.pendant(1.95, 1.1, 2.85, -0.4, 0);
    }),
    moving: [
      moving([c[0], y, c[1]], { kind: 'dial', axis: 'y', steps: places }, (b) => {
        b.cyl('glass', '#cfeaf5', 0.92, 0.02, [0, 0.02, 0], 'y', 40);
        b.ring('metal', '#8e99a6', 0.92, 0.012, [0, 0.02, 0], [PI / 2, 0, 0]);
        b.cyl('metal', IRON, 0.2, 0.06, [0, 0.03, 0], 'y', 24);
        // a mark at each place
        for (const k of range(places)) {
          const a = placeAngle(k);
          b.box(
            'dark',
            '#39424d',
            [0.1, 0.004, 0.012],
            [Math.cos(a) * 0.5, 0.032, Math.sin(a) * 0.5],
            [0, -a, 0],
          );
        }
        b.bolts([0, 0.06, 0], 0.14, 6, 'y', 0.02);
      }),
      // one slider per cycle comes down the track onto the glass, and is carried on
      keyed(
        [c[0], 0, c[1]],
        'y',
        [
          { t: 0, at: [-0.34, 0.14, 0] },
          { t: 0.08, at: [-0.34, 0.14, 0] },
          { t: 0.34, at: [-0.06, 0.02, 0] },
          { t: 0.46, at: [0, 0, 0] },
          { t: PRESS.feed, at: [0, 0, 0] },
          { t: 1, at: [0, 0, 0], angle: stepAngle },
        ],
        (b) => onGlass(b, 0),
        { material: true },
      ),
      keyed(
        [c[0], 0, c[1]],
        'y',
        [
          { t: 0, angle: 0 },
          { t: PRESS.feed, angle: 0 },
          { t: 1, angle: stepAngle },
        ],
        (b) => {
          for (const k of range(accept - 1)) onGlass(b, k + 1);
        },
        { material: true },
      ),
      // accept pusher; the slider it sends off the glass, down the chute and into the bin
      keyed(
        [c[0], glass + 0.06, c[1]],
        'y',
        [{ t: 0 }, { t: 0.08 }, { t: 0.3, at: slide(push, 0) }, { t: 0.5 }, { t: 1 }],
        (b) => pusher(b, accept),
      ),
      keyed(
        [c[0], 0, c[1]],
        'y',
        [
          { t: 0 },
          { t: 0.08 },
          { t: 0.3, at: slide(push, 0) },
          { t: 0.46, at: slide(0.66, spout - glass + 0.02) },
          { t: 0.58, at: slide(0.82, 1.05 - glass), show: false },
          { t: 1, show: false },
        ],
        (b) => onGlass(b, accept),
        { material: true },
      ),
      // the reject pusher, at rest
      keyed([c[0], glass + 0.06, c[1]], 'y', [{ t: 0 }, { t: 1 }], (b) => pusher(b, reject)),
      moving([bowl[0], bowl[1] + 0.155, 0], { kind: 'swing', axis: 'y', amp: 0.05, hz: 8 }, (b) => {
        for (const i of range(16))
          b.box(
            'metal',
            GOLD,
            [0.08, 0.05, 0.1],
            [Math.cos(i * 1.9) * 0.25, 0, Math.sin(i * 1.9) * 0.25],
            [0, i, 0],
          );
      }),
    ],
    flows: [],
  };
}
