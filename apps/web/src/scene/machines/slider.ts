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

/** Melting and dosing: hopper, furnace drum and a cooled billet conveyor. */
export function materialPrep(): MachineModel {
  return {
    beacon: [1.55, 2.6, 1.35],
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

/**
 * Straight-side forming press with strip feed and a die area behind an interlocked guard. Strip, die, ram and crown
 * share one vertical axis; the ram runs on four pillars between the bolster and the crown.
 */
export function formingPress(): MachineModel {
  const [cx, cz] = [0.15, -0.05];
  /** Top of the strip on the lower die, where the stroke ends, and the underside of the crown. */
  const strip = 1.276;
  const crown = 2.925;
  return {
    beacon: [1.15, 4.1, 0.75],
    cycles: 8,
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
      b.box('metal', '#c8cfd6', [1.92, 0.014, 0.3], [-0.3, strip - 0.007, cz]);
      b.body(PAINT.slate, [0.46, 0.26, 0.62], [-1.12, 0.98, cz], 0.03);
      for (const dz of [-0.28, 0.28]) b.body(PAINT.slate, [0.46, 0.5, 0.06], [-1.12, 1.28, cz + dz], 0.02);
      for (const x of [-0.16, 0, 0.16])
        b.cyl('metal', CHROME, 0.06, 0.52, [-1.12 + x, strip + 0.06, cz], 'z', 12);
      for (const x of [-0.08, 0.08])
        b.cyl('metal', CHROME, 0.06, 0.52, [-1.12 + x, strip - 0.074, cz], 'z', 12);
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
      moving([-1.3, 2.2, cz], { kind: 'spin', axis: 'z', speed: 0.8 }, (b) => {
        b.reel('#c8cfd6', 0.4, 0.28, [0, 0, 0], 'z', '#5f6b79');
        b.cyl('metal', IRON, 0.05, 0.7, [0, 0, -0.25], 'z', 12);
      }),
    ],
    flows: [
      stepped(
        [
          [0.55, 0.626, 1.35],
          [1.6, 0.626, 1.35],
        ],
        6,
        (b) => sliderPiece(b, ALLOY),
      ),
    ],
  };
}

/** Surface finishing: rotating barrels in a row of open tanks under a travelling hoist. */
export function surfaceLine(): MachineModel {
  const tanks = range(5).map((i) => -2.6 + i * 1.25);
  const bath = ['#1d4f5a', '#2a5948', '#244e70', '#50562f', '#28596a'];
  return {
    beacon: [3.35, 3.25, -1.2],
    fixed: build((b) => {
      b.box('dark', '#39424d', [7, 0.1, 2.9], [0, 0.05, 0]);
      tanks.forEach((x, i) => {
        b.body('#7c8794', [1.12, 1.1, 1.7], [x, 0.7, 0.05], 0.05);
        for (const dz of [-0.82, 0.92]) b.box('metal', STEEL, [1.16, 0.08, 0.1], [x, 1.27, dz]);
        for (const dx of [-0.53, 0.53]) b.box('metal', STEEL, [0.1, 0.08, 1.7], [x + dx, 1.27, 0.05]);
        b.box('glass', bath[i]!, [0.98, 0.02, 1.6], [x, 1.22, 0.05]);
        b.box('paint', bath[i]!, [0.98, 0.02, 1.6], [x, 1.16, 0.05]);
        b.box('metal', IRON, [0.1, 0.36, 0.1], [x - 0.4, 1.36, -0.75]);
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
      b.pipe(
        '#2f74a8',
        0.09,
        [
          [-3.3, 0.35, -1.15],
          [3.3, 0.35, -1.15],
        ],
        'paint',
      );
      // fume hoods behind the tanks
      b.cyl('paint', '#4f6f7f', 0.2, 6.2, [0, 1.75, -1.2], 'x', 20);
      tanks.forEach((x) => b.box('paint', '#4f6f7f', [0.8, 0.26, 0.3], [x, 1.55, -1.0]));
      // hoist gantry
      for (const x of [-3.42, 3.42])
        for (const z of [-1.3, 1.25]) {
          b.box('paint', PAINT.yellow, [0.16, 3.3, 0.16], [x, 1.65, z]);
          b.box('dark', '#39424d', [0.34, 0.06, 0.34], [x, 0.1, z]);
        }
      for (const z of [-1.3, 1.25]) {
        b.box('paint', PAINT.yellow, [7, 0.24, 0.06], [0, 3.22, z]);
        for (const y of [3.1, 3.34]) b.box('paint', PAINT.yellow, [7, 0.04, 0.26], [0, y, z]);
      }
      // walkway in front
      b.screen('#8f9aa6', 6.4, 0.5, [0, 0.16, 1.25], 'y');
      b.panel(3.2, 0.8, PI / 2);
    }),
    moving: [
      moving([0, 3.0, 0.02], { kind: 'slide', axis: 'x', amp: 2.5, hz: 0.05 }, (b) => {
        // the bridge hangs between the rails; its wheels run on their lower flanges
        b.body(PAINT.slate, [0.7, 0.22, 2.2], [0, 0.22, -0.045], 0.04);
        for (const x of [-0.26, 0.26])
          for (const s of [-1, 1]) {
            b.cyl('dark', DARK, 0.06, 0.06, [x, 0.18, -0.045 + s * 1.185], 'z', 14);
            b.cyl('metal', IRON, 0.025, 0.16, [x, 0.18, -0.045 + s * 1.12], 'z', 8);
          }
        b.motor(0, 0.46, -0.5, 'x', 0.7);
        for (const z of [-0.42, 0.42]) b.cyl('metal', STEEL, 0.015, 1.1, [0, -0.4, z], 'y', 6);
        b.cyl('metal', '#8e99a6', 0.26, 0.95, [0, -1.1, 0], 'z', 6);
        for (const z of [-0.5, 0.5]) b.box('metal', IRON, [0.1, 0.45, 0.05], [0, -0.95, z]);
      }),
      moving(
        tanks.map((x): V3 => [x, 1.3, 0.05]),
        { kind: 'spin', axis: 'z', speed: 1.1 },
        (b) => {
          b.cyl('metal', '#6d7986', 0.3, 1.1, [0, 0, 0], 'z', 6);
          for (const z of [-0.55, 0, 0.55]) b.ring('metal', '#b9c4ce', 0.3, 0.025, [0, 0, z]);
          b.cyl('metal', IRON, 0.05, 1.76, [0, 0, 0.05], 'z', 8);
        },
        { jitter: 0.2 },
      ),
    ],
    flows: [],
  };
}

/**
 * Rotary assembly: a dial that turns one nest at a time under four press stations. The stations stand over nests, and
 * strike while the dial is still.
 */
export function rotaryAssembly(): MachineModel {
  const stations = range(4).map((i): V3 => [Math.cos((i * PI) / 2) * 0.85, 0, Math.sin((i * PI) / 2) * 0.85]);
  const bowls: V3[] = [
    [-1.3, 1.3, -1.3],
    [1.3, 1.3, -1.3],
    [-1.3, 1.3, 1.1],
  ];
  return {
    beacon: [1.8, 3.1, -1.8],
    cycles: 8,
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
          const a = (i * PI) / 3;
          b.cable(['#2f6db0', '#20262e'][i % 2]!, 0.016, [
            [Math.cos(a) * 0.3, 2.3, Math.sin(a) * 0.3],
            [Math.cos(a) * 0.65, 2.48, Math.sin(a) * 0.65],
            [Math.cos(a) * 0.85, 2.25, Math.sin(a) * 0.85],
          ]);
        }),
      );
      for (const [x, , z] of stations) b.body(PAINT.slate, [0.26, 0.5, 0.26], [x, 2.02, z], 0.03);
      for (const [x, y, z] of bowls) {
        b.cyl('paint', PAINT.slate, 0.3, 0.2, [x, 1.1, z], 'y', 22);
        b.cone('metal', STEEL, 0.44, 0.32, 0.28, [x, y, z], 28);
        b.ring('metal', CHROME, 0.43, 0.035, [x, y + 0.14, z], [PI / 2, 0, 0]);
        b.ring('metal', CHROME, 0.34, 0.025, [x, y + 0.02, z], [PI / 2, 0, 0]);
        b.rod('metal', ALLOY, 0.04, [x * 0.82, 1.36, z * 0.82], [x * 0.5, 1.22, z * 0.5], 6);
      }
      b.conveyor(0.95, 2.05, 1.2, 1.2, 0.34);
      b.pendant(-1.95, 1.95, 2.3, -0.05, 0);
    }),
    moving: [
      moving([0, 1.12, 0], { kind: 'dial', axis: 'y', steps: 8 }, (b) => {
        b.cyl('metal', '#d6dde4', 1.05, 0.1, [0, 0, 0], 'y', 40);
        for (const i of range(8)) {
          const a = (i * PI) / 4;
          const [c, s] = [Math.cos(a) * 0.85, Math.sin(a) * 0.85];
          b.box('dark', '#39424d', [0.26, 0.1, 0.26], [c, 0.09, s], [0, -a, 0]);
          b.box('metal', GOLD, [0.14, 0.07, 0.11], [c, 0.17, s], [0, -a, 0]);
        }
        b.bolts([0, 0.06, 0], 0.5, 8, 'y', 0.03);
      }),
      press(
        // the top of a part in its nest
        stations.map(([x, , z]): V3 => [x, 1.325, z]),
        { axis: 'y', stroke: -0.17, guide: 1.77 },
        (b) => {
          b.cyl('dark', DARK, 0.035, 0.14, [0, 0.07, 0], 'y', 10);
          b.box('paint', PAINT.orange, [0.18, 0.1, 0.18], [0, 0.19, 0]);
          b.cyl('metal', CHROME, 0.06, 0.5, [0, 0.49, 0], 'y', 14);
        },
      ),
      moving(
        bowls,
        { kind: 'swing', axis: 'y', amp: 0.07, hz: 8 },
        (b) => {
          for (const i of range(16))
            b.box(
              'metal',
              i % 2 ? GOLD : ALLOY,
              [0.08, 0.05, 0.1],
              [
                Math.cos(i * 1.9) * (0.12 + (i % 3) * 0.08),
                0.08,
                Math.sin(i * 1.9) * (0.12 + (i % 3) * 0.08),
              ],
              [0, i, i * 0.3],
            );
        },
        { stagger: 1 },
      ),
    ],
    flows: [
      stepped(
        [
          [1.0, 1.226, 1.2],
          [2.0, 1.226, 1.2],
        ],
        5,
        sliderPiece,
      ),
    ],
  };
}

/** Vision inspection of loose sliders on a glass disc. */
export function sliderInspection(): MachineModel {
  return {
    beacon: [1.9, 2.5, -1],
    fixed: build((b) => {
      b.feet(3.6, 1.9);
      b.body(PAINT.white, [3.8, 0.8, 2.2], [0, 0.52, 0], 0.07);
      b.body(PAINT.blue, [3.84, 0.08, 2.24], [0, 0.95, 0], 0.03);
      b.cyl('metal', STEEL, 0.95, 0.06, [0.1, 1.02, 0], 'y', 40);
      // feeder bowl and chute
      b.cyl('paint', PAINT.slate, 0.34, 0.2, [-1.4, 1.1, -0.3], 'y', 22);
      b.cone('metal', STEEL, 0.46, 0.34, 0.3, [-1.4, 1.34, -0.3], 28);
      b.ring('metal', CHROME, 0.45, 0.03, [-1.4, 1.49, -0.3], [PI / 2, 0, 0]);
      b.box('metal', ALLOY, [0.7, 0.04, 0.12], [-0.85, 1.22, 0.1], [0, -0.5, -0.12]);
      // cameras on brackets
      for (const [x, z] of [
        [0.5, -0.75],
        [0.9, 0.35],
        [-0.1, 0.85],
      ] as const) {
        b.box('metal', IRON, [0.07, 1.0, 0.07], [x * 1.25, 1.5, z * 1.2]);
        b.body(DARK, [0.2, 0.34, 0.22], [x, 1.8, z], 0.02, 'dark');
        b.cyl('metal', '#8e99a6', 0.08, 0.14, [x, 1.58, z], 'y', 16);
        b.ring('glow', '#e6f3ff', 0.16, 0.02, [x, 1.42, z], [PI / 2, 0, 0]);
      }
      // accept and reject bins
      b.body('#2f9e6b', [0.6, 0.45, 0.5], [1.5, 1.2, -0.6], 0.03);
      b.body('#b8352f', [0.6, 0.45, 0.5], [1.5, 1.2, 0.4], 0.03);
      b.box('dark', '#161a20', [0.52, 0.02, 0.42], [1.5, 1.43, -0.6]);
      b.box('dark', '#161a20', [0.52, 0.02, 0.42], [1.5, 1.43, 0.4]);
      b.guard(3.7, 1.35, 2.15, [0, 0, 0], 1.0);
      b.pendant(1.95, 1.15, 2.2, -0.3, 0);
    }),
    moving: [
      moving([0.1, 1.06, 0], { kind: 'spin', axis: 'y', speed: -0.9 }, (b) => {
        b.cyl('glass', '#cfeaf5', 0.9, 0.02, [0, 0.02, 0], 'y', 40);
        for (const i of range(18)) {
          const a = (i * PI) / 9;
          b.box(
            'metal',
            GOLD,
            [0.12, 0.05, 0.08],
            [Math.cos(a) * 0.76, 0.055, Math.sin(a) * 0.76],
            [0, -a, 0],
          );
        }
        b.cyl('metal', IRON, 0.16, 0.12, [0, 0.04, 0], 'y', 18);
      }),
      moving([-1.4, 1.45, -0.3], { kind: 'swing', axis: 'y', amp: 0.07, hz: 8 }, (b) => {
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
