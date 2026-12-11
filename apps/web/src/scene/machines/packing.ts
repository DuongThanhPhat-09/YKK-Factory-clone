import { arcZ, type Builder, range, type V3 } from '../kit';
import { sliderPiece } from './slider';
import { type Key, rollerSpeed } from './motion';
import { WEB_SPEED } from '../materials/surfaces';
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

/* Conceptual equipment for inspection, sorting and packing. See the note in weaving.ts. */

export const carton = (b: Builder) => {
  b.box('fabric', '#b88a56', [0.5, 0.36, 0.42], [0, 0.18, 0]);
  b.box('paint', '#e0cda4', [0.505, 0.006, 0.07], [0, 0.362, 0]);
  b.box('paint', '#f3f5f7', [0.18, 0.12, 0.006], [0.08, 0.2, 0.212]);
};

/** Open carton on its way to the packing head. */
const openCarton = (b: Builder, filled: boolean) => {
  const c = '#b88a56';
  b.box('fabric', c, [0.5, 0.02, 0.42], [0, 0.01, 0]);
  for (const s of [-1, 1]) {
    b.box('fabric', c, [0.5, 0.36, 0.015], [0, 0.18, s * 0.2]);
    b.box('fabric', c, [0.015, 0.36, 0.42], [s * 0.2425, 0.18, 0]);
    b.box('fabric', '#a67a48', [0.5, 0.012, 0.16], [0, 0.33, s * 0.28], [s * 0.5, 0, 0]);
  }
  if (filled) b.body('#c7d6e2', [0.28, 0.07, 0.34], [0, 0.075, 0], 0.03);
};

/** Web inspection: tape or chain crosses a lit table under a scanning camera. */
export function webInspection(surface: 'tape' | 'chain' | 'chainMetal', color: string): MachineModel {
  const lanes = [-0.36, 0, 0.36];
  return {
    beacon: [1.95, 2.45, -1.05],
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
      b.pendant(1.15, 1.1, 2.15, 0.45, 0.25);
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
        { kind: 'spin', axis: 'z', speed: -rollerSpeed(WEB_SPEED.tape, 0.29) },
        (b) => {
          for (const z of lanes) b.reel(color, 0.29, 0.28, [0, 0, z], 'z', '#7d8996');
          b.cyl('metal', IRON, 0.04, 1.7, [0, 0, 0], 'z', 10);
        },
        { jitter: 0.06 },
      ),
      moving(
        [
          [-1.15, 1.1, 0],
          [1.15, 1.1, 0],
        ],
        { kind: 'spin', axis: 'z', speed: rollerSpeed(WEB_SPEED.tape, 0.056) },
        (b) => {
          b.cyl('metal', CHROME, 0.056, 1.3, [0, 0, 0], 'z', 14);
          b.box('dark', IRON, [0.114, 0.015, 1.25], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}

/** Sorting conveyor with scanner arches and swing diverters. Carries loose sliders or bagged zippers. */
export function sorter(load: 'slider' | 'bag'): MachineModel {
  const bins = range(3).map((i) => -1.6 + i * 1.8);
  const z = -0.6;
  return {
    beacon: [3.35, 2.1, -1.2],
    fixed: build((b) => {
      b.conveyor(-3.4, 3.4, z, 0.95, 0.75);
      bins.forEach((x, i) => {
        b.box('metal', STEEL, [0.62, 0.03, 0.95], [x, 0.76, 0.25], [0.42, 0, 0]);
        for (const s of [-0.31, 0.31])
          b.box('metal', '#9aa5b1', [0.025, 0.14, 0.95], [x + s, 0.82, 0.25], [0.42, 0, 0]);
        // wheeled bin
        const c = ['#2b6cb0', '#1f8a8c', '#c8692a'][i]!;
        for (const [w, d, dx, dz] of [
          [1.1, 0.04, 0, -0.38],
          [1.1, 0.04, 0, 0.38],
          [0.04, 0.8, -0.53, 0],
          [0.04, 0.8, 0.53, 0],
        ] as const)
          b.box('paint', c, [w, 0.5, d], [x + dx, 0.42, 0.98 + dz]);
        b.box('paint', c, [1.1, 0.04, 0.8], [x, 0.2, 0.98]);
        b.box('metal', load === 'slider' ? '#d6b25a' : '#cfd9e2', [1.0, 0.24, 0.7], [x, 0.36, 0.98]);
        for (const dx of [-0.45, 0.45])
          for (const dz of [-0.3, 0.3])
            b.cyl('dark', '#20262e', 0.07, 0.05, [x + dx, 0.08, 0.98 + dz], 'x', 12);
        b.plate([x, 0.5, 1.385], 0.3);
      });
      for (const x of [-2.6, 2.85]) {
        for (const dz of [-0.5, 0.5]) b.box('metal', STEEL, [0.07, 1.95, 0.07], [x, 0.98, z + dz]);
        b.body(PAINT.white, [0.34, 0.28, 1.1], [x, 1.95, z], 0.04);
        b.box('glow', '#2aa7c9', [0.03, 0.015, 0.7], [x, 1.8, z]);
        b.fine(() => b.box('dark', '#10161e', [0.02, 0.14, 0.5], [x + 0.175, 1.95, z]));
      }
      b.motor(-3.2, 0.5, z - 0.6, 'x');
      b.cabinet(0.2, -1.28, 0.8, 1.6, 0.36);
      b.panel(3.25, 0.5, 0.3);
    }),
    moving: [
      moving(
        bins.map((x): V3 => [x - 0.3, 1.06, z + 0.42]),
        { kind: 'swing', axis: 'y', amp: 0.12, hz: 0.4 },
        (b) => {
          b.body('#dba91b', [0.75, 0.13, 0.04], [0.36, 0, -0.15], 0.015);
          b.cyl('metal', IRON, 0.07, 0.24, [0, -0.04, -0.06], 'y', 14);
        },
        { stagger: 2.1 },
      ),
    ],
    flows: [
      flow(
        [
          [-3.4, load === 'slider' ? 0.976 : 0.956, z],
          [3.4, load === 'slider' ? 0.976 : 0.956, z],
        ],
        13,
        0.5,
        (b) => {
          if (load === 'slider') sliderPiece(b);
          else {
            b.body('#c7d6e2', [0.3, 0.07, 0.4], [0, 0.03, 0], 0.03, 'paint');
            b.box('paint', '#f3f5f7', [0.12, 0.005, 0.16], [0.04, 0.067, 0]);
          }
        },
      ),
      ...bins.map((x) =>
        flow(
          [
            [x, 1.0, -0.15],
            [x, 0.64, 0.65],
          ],
          2,
          0.45,
          (b) =>
            load === 'slider' ? sliderPiece(b) : b.body('#c7d6e2', [0.3, 0.07, 0.3], [0, 0.03, 0], 0.03),
        ),
      ),
    ],
  };
}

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
  const zip = (b: Builder, slider: boolean) => {
    b.box('fabric', '#8a4168', [0.46, 0.012, 0.22], [0, 0, 0]);
    b.box('metal', '#e1e7ed', [0.46, 0.025, 0.035], [0, 0.008, 0]);
    if (slider) b.box('metal', '#d6b25a', [0.1, 0.05, 0.07], [0, 0.03, 0]);
  };
  return {
    beacon: [2.2, 2.65, -1.15],
    cycles: 5,
    fixed: build((b) => {
      b.conveyor(-2.3, 2.3, 0.45, 0.95, 0.6);
      b.body(PAINT.white, [3.4, 0.85, 1.0], [0, 0.5, -0.65], 0.06);
      b.body('#2f6db0', [3.44, 0.08, 1.04], [0, 0.96, -0.65], 0.03);
      // chain supply and ultrasonic cutter
      for (const s of [-0.3, 0.3]) b.box('paint', PAINT.slate, [0.1, 1.1, 0.06], [-1.9, 1.5, 0.45 + s]);
      b.ribbon(
        'chain',
        '#8a4168',
        [
          ...arcZ(bz, -1.9, 1.95, 0.3, PI * 0.5, 0, 5),
          [-1.5, 1.25, bz],
          [-1.36, 0.975, bz],
          [-1.2, 0.962, bz],
        ],
        0.24,
        'z',
      );
      b.body(PAINT.slate, [0.36, 1.0, 0.4], [-1.2, 1.5, -0.1], 0.04);
      b.body(PAINT.slate, [0.36, 0.3, 0.75], [-1.2, 1.85, 0.3], 0.04);
      b.box('metal', IRON, [0.1, 0.01, 0.34], [-1.2, 0.957, bz]);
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
      b.panel(2.15, 1.1, 0.3);
    }),
    moving: [
      moving([-1.9, 1.95, 0.45], { kind: 'spin', axis: 'z', speed: -1 }, (b) => {
        b.reel('#8a4168', 0.29, 0.34, [0, 0, 0], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.04, 0.7, [0, 0, 0], 'z', 10);
      }),
      press([-1.2, 0.97, bz], { axis: 'y', stroke: -0.2, guide: 1.7 }, (b) => {
        b.box('metal', CHROME, [0.04, 0.22, 0.3], [0, 0.11, 0]);
        b.box('paint', PAINT.orange, [0.2, 0.16, 0.34], [0, 0.3, 0]);
        b.cyl('metal', CHROME, 0.06, 0.44, [0, 0.6, 0], 'y', 14);
      }),
      press(
        // the top of a slider on the belt
        heads.map((x): V3 => [x, 1.012, bz]),
        { axis: 'y', stroke: -0.2, guide: 1.4 },
        (b) => {
          b.box('dark', DARK, [0.14, 0.1, 0.14], [0, 0.05, 0]);
          b.cyl('metal', CHROME, 0.045, 0.6, [0, 0.4, 0], 'y', 12);
        },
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
          [start, 0.957, bz],
          [start + pitch, 0.957, bz],
        ],
        1,
        (b) => zip(b, false),
      ),
      // five places, the last of them down the end of the belt
      stepped(
        [
          [start + pitch, 0.957, bz],
          [start + pitch * 5.5, 0.957, bz],
          [start + pitch * 5.5 + 0.1, 0.674, bz],
        ],
        5,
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
  return {
    beacon: [2.2, 2.65, -1.25],
    cycles: 2,
    fixed: build((b) => {
      b.conveyor(-2.1, 2.35, boxZ, 0.75, 0.75);
      b.conveyor(-2.2, 0.1, bagZ, 1.05, 0.5);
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
      b.panel(2.2, 1.25, 0.2);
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
      moving([gx, bagY, bagZ], { kind: 'track', keys: bag }, bagPiece),
      moving([1.65, 1.72, 0.55], { kind: 'spin', axis: 'z', speed: 2.2 }, (b) =>
        b.reel('#d8c48f', 0.2, 0.1, [0, 0, 0], 'z', '#7d8996'),
      ),
    ],
    flows: [
      stepped([at(-2), at(1)], 3, (b) => openCarton(b, false)),
      stepped([at(1), at(2)], 1, (b) => openCarton(b, true)),
      stepped([at(2), at(3)], 1, (b) => carton(b)),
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

/** Print-and-apply labeller with a tamp head and a verification scanner. Cartons stop in front of the head. */
export function labeler(): MachineModel {
  const tx = 0.1;
  const ty = 1.02;
  /** Side of a carton on the belt, and the front of the cabinet the tamp comes out of. */
  const side = 0.45 - 0.21;
  const cabinet = -0.5;
  return {
    beacon: [1.9, 2.3, -1.05],
    cycles: 3,
    fixed: build((b) => {
      b.conveyor(-2.05, 2.05, 0.45, 0.75, 0.75);
      b.body(PAINT.white, [1.1, 1.55, 0.7], [0.1, 0.8, -0.85], 0.06);
      b.body(PAINT.teal, [1.14, 0.1, 0.74], [0.1, 1.5, -0.85], 0.03);
      b.body(PAINT.teal, [0.8, 0.75, 0.16], [0.1, 1.9, -0.6], 0.04);
      b.ribbon(
        'tape',
        '#f3f5f7',
        [
          [-0.1, 1.74, -0.42],
          [-0.12, 1.4, -0.42],
          [0.3, 1.36, -0.42],
          [0.46, 1.7, -0.42],
        ],
        0.12,
        'z',
      );
      b.screenUnit([-1.3, 1.2, -0.7], 0);
      b.cyl('metal', IRON, 0.08, 0.06, [tx, ty, cabinet + 0.02], 'z', 16);
      // scanner arch
      for (const z of [0.0, 0.9]) b.box('metal', STEEL, [0.07, 1.7, 0.07], [-1.1, 0.85, z]);
      b.body(PAINT.white, [0.22, 0.2, 1.0], [-1.1, 1.72, 0.45], 0.04);
      b.box('glow', '#d94a4a', [0.015, 0.01, 0.7], [-1.1, 1.615, 0.45]);
      b.panel(1.75, 1.1, 0.2);
      b.cabinet(-1.3, -0.95, 0.7, 1.5, 0.4);
    }),
    moving: [
      moving([-0.1, 1.95, -0.44], { kind: 'spin', axis: 'z', speed: 1.6 }, (b) =>
        b.reel('#f3f5f7', 0.26, 0.12, [0, 0, 0], 'z'),
      ),
      moving([0.48, 1.8, -0.44], { kind: 'spin', axis: 'z', speed: 2.4 }, (b) =>
        b.reel('#d5dbe1', 0.14, 0.12, [0, 0, 0], 'z'),
      ),
      press([tx, ty, side], { axis: 'z', stroke: 0.42, guide: cabinet }, (b) => {
        b.box('dark', DARK, [0.2, 0.14, 0.05], [0, 0, -0.025]);
        b.cyl('metal', CHROME, 0.035, 0.8, [0, 0, -0.44], 'z', 10);
      }),
    ],
    flows: [
      stepped(
        [
          [tx - 2, 0.752, 0.45],
          [tx + 2, 0.752, 0.45],
        ],
        4,
        (b) => carton(b),
      ),
    ],
  };
}
