import * as THREE from 'three';
import { arcX, arcZ, type Builder, range, type V3, type Surface } from '../kit';
import {
  build,
  CHROME,
  DARK,
  flow,
  IRON,
  keyed,
  type MachineModel,
  moving,
  type MovingPart,
  PAINT,
  PI,
  port,
  type Ports,
  press,
  STEEL,
  turning,
} from './types';
import { WEB_SPEED } from '../materials/surfaces';
import { PRESS, rollerSpeed } from './motion';

/* Conceptual equipment for the three fastener chains. See the note in weaving.ts. */

const BRASS = '#cf9a4c';
/** Coil former: nip rollers that pull the filament in, their height, radius and filament speed in m/s. */
const NIP = { y: 1.74, r: 0.035, speed: 0.25 } as const;
/** Metres of tape drawn through the mould between two shots. */
export const MOLD_STEP = 0.12;
/** Metal element machine: metres of tape moved, and of wire drawn in, per press stroke. */
export const METAL_FEED = { step: 0.1, wire: 0.03 } as const;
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
    // unwinding on the left, winding on the right, at the speed of the web
    { kind: 'spin', axis: 'z', speed: -rollerSpeed(WEB_SPEED.chain, 0.45) },
    (b) => {
      b.reel(color, 0.45, width, [0, 0, 0], 'z', '#7d8996');
      b.cyl('metal', IRON, 0.05, width + 0.5, [0, 0, -0.2], 'z', 12);
    },
  );
const guideRollers = (z: number, width: number): MovingPart =>
  moving(
    [
      [-1.5, 1.17, z],
      [1.5, 1.17, z],
    ],
    { kind: 'spin', axis: 'z', speed: rollerSpeed(WEB_SPEED.chain, 0.066) },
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

/** The web comes in under the left guide roller, and goes out under the right one; `x` is where it is worked on. */
const chainPorts = (z: number, x: number): Ports => ({
  input: port([-1.5, DECK, z], [1, 0, 0]),
  process: [x, DECK, z],
  output: port([1.5, DECK, z], [1, 0, 0]),
});

/** Coil line: two sewing heads join the coil to a pair of tapes. */
function coilStitcher(): MachineModel {
  const z = 0.25;
  const heads = [-0.75, 0.55];
  return {
    beacon: [1.5, 2.6, -0.95],
    ports: chainPorts(z, heads[0]!),
    fixed: build((b) => {
      chainBench(b, 'coil', z);
      b.ribbon(
        'tape',
        LINE.coil.tape,
        webPath(z)
          .slice(0, 11)
          .concat([[-0.6, DECK, z]]),
        0.46,
        'z',
      );
      b.ribbon('chain', LINE.coil.tape, [[-0.6, DECK, z], ...webPath(z).slice(11)], 0.46, 'z');
      for (const x of heads) {
        // sewing head: column, arm and nose
        b.body(PAINT.white, [0.55, 1.0, 0.45], [x, 1.5, -0.62], 0.08);
        b.body(PAINT.white, [0.46, 0.36, 1.2], [x, 1.98, -0.15], 0.1);
        b.body(PAINT.white, [0.4, 0.5, 0.34], [x, 1.78, 0.3], 0.08);
        b.box('paint', LINE.coil.trim, [0.48, 0.06, 1.0], [x, 2.02, -0.15]);
        b.box('metal', STEEL, [0.5, 0.05, 0.6], [x, 1.05, z]);
        b.box('metal', CHROME, [0.16, 0.02, 0.2], [x, 1.13, z + 0.04]); // presser foot
        b.fine(() => {
          b.box('glow', '#dff3ff', [0.2, 0.02, 0.03], [x, 1.52, 0.42]);
          b.cyl('metal', CHROME, 0.03, 0.1, [x + 0.12, 2.2, 0.1], 'y', 8);
          b.thread('#f3f5f7', [
            [x + 0.1, 2.5, -0.5],
            [x + 0.12, 2.26, 0.1],
            [x, 1.9, 0.48],
            [x, 1.5, z + 0.06],
          ]);
        });
        b.bobbin('#f3f5f7', [x + 0.1, 2.36, -0.5], 0.1, 0.24);
        // coil supply
        b.rod('metal', STEEL, 0.02, [x - 0.35, 1.0, -0.62], [x - 0.35, 2.35, -0.62]);
        b.thread(
          '#f3f5f7',
          [
            [x - 0.35, 2.1, -0.45],
            [x - 0.2, 1.4, 0],
            [x, DECK + 0.02, z],
          ],
          0.014,
        );
      }
      b.box('glass', '#b9dfee', [2.4, 0.42, 0.012], [-0.1, 1.3, 0.78]);
      b.box('metal', STEEL, [2.46, 0.03, 0.03], [-0.1, 1.52, 0.78]);
      b.pendant(1.55, 0.85, 2.0, 0.35, 0.3);
    }),
    moving: [
      reels(z, LINE.coil.tape, 0.5),
      guideRollers(z, 0.7),
      moving(
        heads.map((x): V3 => [x, 1.42, z + 0.06]),
        { kind: 'slide', axis: 'y', amp: 0.09, hz: 3.4 },
        (b) => {
          b.cyl('metal', CHROME, 0.028, 0.5, [0, 0.16, 0], 'y', 10);
          b.cyl('metal', '#f3f5f7', 0.01, 0.2, [0, -0.17, 0], 'y', 6);
          b.box('metal', IRON, [0.1, 0.07, 0.1], [0, 0.0, 0]);
        },
        { stagger: 1.4 },
      ),
      moving(
        heads.map((x): V3 => [x + 0.32, 1.98, -0.5]),
        { kind: 'spin', axis: 'x', speed: 10 },
        (b) => {
          b.cyl('paint', LINE.coil.trim, 0.2, 0.09, [0, 0, 0], 'x', 22);
          b.box('metal', CHROME, [0.11, 0.36, 0.05], [0, 0, 0]);
        },
      ),
      moving(
        heads.map((x): V3 => [x - 0.35, 2.1, -0.62]),
        { kind: 'spin', axis: 'z', speed: 1.3 },
        (b) => b.reel('#f3f5f7', 0.2, 0.2, [0, 0, 0.12], 'z', '#7d8996'),
      ),
    ],
    flows: [],
  };
}

/** Metal line: forming rolls close and calibrate the elements, a brush polishes them. */
function metalCalibrator(): MachineModel {
  const z = 0.25;
  const stands = [-0.95, -0.35];
  return {
    beacon: [1.5, 2.6, -0.95],
    ports: chainPorts(z, stands[1]!),
    fixed: build((b) => {
      chainBench(b, 'metal', z);
      b.ribbon('chainMetal', LINE.metal.tape, webPath(z), 0.4, 'z');
      for (const x of stands)
        for (const dz of [-0.42, 0.42]) {
          b.body('#4b5765', [0.34, 0.95, 0.16], [x, 1.48, z + dz], 0.03);
          b.cyl('metal', CHROME, 0.04, 0.4, [x, 2.05, z + dz], 'y', 10);
          b.ring('paint', '#b8352f', 0.1, 0.018, [x, 2.24, z + dz], [PI / 2, 0, 0]);
        }
      for (const x of stands) b.box('paint', PAINT.orange, [0.34, 0.1, 1.0], [x, 1.98, z]);
      // polishing hood with extraction
      b.body('#59636f', [0.95, 0.36, 0.9], [0.72, 1.72, z], 0.06);
      b.pipe('#aab4bf', 0.11, [
        [0.72, 1.85, z],
        [0.72, 2.4, z],
        [0.72, 2.4, -0.9],
        [0.72, 0.9, -0.95],
      ]);
      for (const dx of [-0.42, 0.42]) b.box('metal', STEEL, [0.06, 0.6, 0.06], [0.72 + dx, 1.3, z - 0.4]);
      for (const dz of [-0.36, 0.36]) b.box('metal', IRON, [0.14, 0.34, 0.04], [0.72, 1.45, z + dz]);
      b.box('glass', '#b9dfee', [0.95, 0.4, 0.012], [0.72, 1.36, z + 0.46]);
      b.motor(-0.65, 1.28, -0.75, 'x', 1.0);
      b.body(PAINT.yellow, [0.12, 0.7, 0.4], [-0.1, 1.35, -0.6], 0.04);
      b.hazard([1.2, 0.08, 0.02], [-0.65, 0.92, 1.03]);
      b.pendant(1.55, 0.85, 2.0, 0.35, 0.3);
    }),
    moving: [
      reels(z, LINE.metal.tape, 0.44),
      guideRollers(z, 0.7),
      // the chain passes between a roll above and a roll below, which turn against each other
      ...[1, -1].map((s) =>
        moving(
          stands.map((x): V3 => [x, DECK + s * 0.206, z]),
          { kind: 'spin', axis: 'z', speed: s * 2.6 },
          (b) => {
            b.cyl('metal', CHROME, 0.2, 0.5, [0, 0, 0], 'z', 24);
            b.cyl('metal', IRON, 0.06, 0.86, [0, 0, 0], 'z', 12);
            b.box('dark', IRON, [0.34, 0.05, 0.52], [0, 0, 0]);
          },
        ),
      ),
      moving([0.72, DECK + 0.29, z], { kind: 'spin', axis: 'z', speed: 14 }, (b) => {
        b.cyl('metal', IRON, 0.04, 0.8, [0, 0, 0], 'z', 10);
        b.cyl('fabric', '#b59256', 0.28, 0.6, [0, 0, 0], 'z', 20);
        for (const k of range(4))
          b.box('fabric', '#8e6f3c', [0.58, 0.04, 0.6], [0, 0, 0], [0, 0, (k * PI) / 4]);
      }),
    ],
    flows: [],
  };
}

/** Vislon line: rotary cutters trim the runner, then the two sides are zipped together. */
function vislonTrimmer(): MachineModel {
  const z = 0.25;
  const cutters = [-0.8, 0.1];
  return {
    beacon: [1.5, 2.6, -0.95],
    ports: chainPorts(z, cutters[1]!),
    fixed: build((b) => {
      chainBench(b, 'vislon', z);
      b.ribbon('chain', LINE.vislon.tape, webPath(z), 0.46, 'z');
      for (const x of cutters) {
        b.body(PAINT.white, [0.6, 1.25, 0.4], [x, 1.6, -0.6], 0.06);
        b.body('#2f8f4a', [0.5, 0.2, 0.8], [x, 2.1, -0.15], 0.05);
        b.motor(x, 2.02, z, 'y', 0.85, '#39424d');
        b.ring('glass', '#bfe6f5', 0.26, 0.07, [x, 1.2, z], [PI / 2, 0, 0]);
        b.box('metal', STEEL, [0.55, 0.05, 0.7], [x, 1.05, z]);
      }
      // joining wedge
      b.body('#2f8f4a', [0.4, 0.3, 0.7], [0.95, 1.36, z], 0.05);
      for (const dz of [-0.27, 0.27]) b.cyl('metal', CHROME, 0.06, 0.3, [0.95, 1.3, z + dz], 'y', 12);
      // runner scrap chute and bin
      b.box('metal', STEEL, [0.4, 0.03, 0.75], [-0.35, 0.9, 1.05], [0.5, 0, 0]);
      b.body('#2c6e57', [0.6, 0.5, 0.36], [-0.35, 0.28, 1.2], 0.03);
      b.guard(2.6, 0.9, 1.2, [-0.2, 0, z], 1.05);
      b.pendant(1.55, 0.85, 2.0, 0.35, 0.3);
    }),
    moving: [
      reels(z, LINE.vislon.tape, 0.5),
      guideRollers(z, 0.7),
      moving(
        // blades just above the web, on the shaft of the motor over it
        cutters.map((x): V3 => [x, DECK + 0.05, z]),
        { kind: 'spin', axis: 'y', speed: 11 },
        (b) => {
          b.cyl('metal', CHROME, 0.045, 0.75, [0, 0.39, 0], 'y', 10);
          for (const k of range(3))
            b.box('metal', '#f3f5f7', [0.4, 0.03, 0.05], [0, 0, 0], [0, (k * PI) / 3, 0]);
        },
      ),
    ],
    flows: [
      flow(
        [
          [-0.35, 1.05, 0.75],
          [-0.35, 0.55, 1.2],
        ],
        3,
        0.4,
        (b) => b.box('paint', '#33c18f', [0.14, 0.03, 0.05], [0, 0, 0]),
      ),
    ],
  };
}

export const chainAssembly = (line: Line): MachineModel =>
  ({ coil: coilStitcher, metal: metalCalibrator, vislon: vislonTrimmer })[line]();

// ------------------------------------------------------------------ element forming

class Helix extends THREE.Curve<THREE.Vector3> {
  // The base constructor is typed as protected.
  constructor() {
    super();
  }

  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = t * PI * 2 * 18;
    return target.set((t - 0.5) * 1.7, Math.sin(a) * 0.11, Math.cos(a) * 0.11);
  }
}

/** Coil former: monofilament is wound on a heated mandrel into a spiral. */
export function coilFormer(): MachineModel {
  const lines = [-0.5, 0.0, 0.5];
  const y = 1.5;
  return {
    beacon: [1.75, 2.5, -1.1],
    ports: {
      input: port([0.32, 2.05, -0.8], [0, -1, 1]),
      process: [0.4, y, 0],
      output: port([1.55, 1.42, 0], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.feet(3.4, 2.1);
      b.body(PAINT.cream, [3.6, 0.86, 2.2], [0, 0.56, 0], 0.07);
      b.body('#b07a12', [3.64, 0.08, 2.24], [0, 1.02, 0], 0.03);
      b.fine(() => range(3).forEach((i) => b.louvre(0.7, 0.3, [-1.1 + i * 1.1, 0.5, 1.11])));
      // drive head and heating chamber
      b.body(PAINT.cream, [0.75, 0.95, 1.7], [-1.35, 1.5, 0], 0.06);
      b.body(PAINT.slate, [0.5, 0.72, 1.6], [-0.75, y, 0], 0.04);
      for (const z of lines) {
        b.box('glow', '#c9602a', [0.36, 0.12, 0.03], [-0.75, y + 0.1, z > 0.4 ? 0.81 : z]);
        b.cyl('metal', '#8e99a6', 0.16, 0.14, [-0.45, y, z], 'x', 20);
        b.box('metal', STEEL, [0.1, 0.5, 0.16], [1.2, 1.28, z]);
      }
      b.fine(() =>
        b.pipe(
          '#b8503f',
          0.04,
          [
            [-0.95, 1.86, -0.6],
            [-0.95, 2.15, -0.6],
            [-0.95, 2.15, -1.05],
            [-0.95, 1.0, -1.05],
          ],
          'paint',
        ),
      );
      // filament rack above
      for (const x of [-0.35, 0.95]) b.box('metal', STEEL, [0.07, 1.4, 0.07], [x, 1.75, -0.95]);
      for (const yy of [2.05, 2.42]) b.box('metal', STEEL, [1.4, 0.06, 0.06], [0.3, yy, -0.95]);
      // bearings of the wind-up shaft
      for (const z of [-0.88, 0.88]) b.box('metal', STEEL, [0.1, 0.46, 0.08], [1.55, 1.25, z]);
      // each filament comes off the rim of its reel, down through a guide eye, and over to the nip rollers
      b.box('metal', STEEL, [1.4, 0.04, 0.04], [0.3, 1.8, -0.95]);
      lines.forEach((z, i) => {
        const off = -0.1 + i * 0.42 - 0.18;
        b.rod('metal', STEEL, 0.012, [off, 1.8, -0.95], [off, 1.8, -0.82], 6);
        b.ring('metal', CHROME, 0.022, 0.007, [off, 1.8, -0.8], [PI / 2, 0, 0]);
        b.thread(
          i === 1 ? '#f3f5f7' : '#58b7cc',
          [
            [off, 2.05, -0.8],
            [off, 1.8, -0.8],
            [-0.37, NIP.y + 0.03, z * 0.8],
            [-0.37, NIP.y - 0.03, z * 0.8],
            [-0.4, y + 0.11, z],
          ],
          0.012,
        );
      });
      // nip roller stands, and the formed coil running from each mandrel up onto the wind-up reel
      for (const z of lines) {
        b.box('metal', IRON, [0.2, 0.04, 0.05], [-0.37, NIP.y - 0.06, z * 0.8 - 0.07]);
        b.thread(
          '#7fcbdc',
          [
            [1.15, y, z],
            [1.4, 1.62, z],
            [1.55, 1.68, z],
          ],
          0.022,
        );
      }
      // cooling fans along the mandrels
      for (const x of [0.1, 0.7]) b.body('#39424d', [0.42, 0.12, 1.4], [x, 1.1, 0], 0.03, 'dark');
      b.guard(2.1, 0.75, 1.7, [0.3, 0, 0], 1.06);
      b.pendant(1.6, 0.9, 2.0, 0.05, 0.3);
      // a flange-mounted servo drives each mandrel from the back of the head
      for (const z of lines) {
        b.box('metal', '#59636f', [0.03, 0.26, 0.26], [-1.745, y, z]);
        b.cyl('paint', '#2a313a', 0.1, 0.3, [-1.91, y, z], 'x', 18);
        b.cyl('dark', '#1d232b', 0.085, 0.08, [-2.1, y, z], 'x', 16);
        b.box('dark', '#39424d', [0.08, 0.06, 0.08], [-1.85, y + 0.12, z]);
        b.fine(() =>
          b.cable('#c8692a', 0.012, [
            [-1.85, y + 0.15, z],
            [-1.82, y + 0.26, z + 0.06],
            [-1.75, y + 0.3, z + 0.12],
          ]),
        );
      }
    }),
    moving: [
      moving(
        lines.map((z): V3 => [0.4, y, z]),
        { kind: 'spin', axis: 'x', speed: 8 },
        (b) => {
          b.add(
            'paint',
            '#7fcbdc',
            new THREE.TubeGeometry(new Helix(), [150, 260, 340][b.lod]!, 0.024, b.lod === 0 ? 4 : 6),
          );
          b.cyl('metal', IRON, 0.04, 1.7, [0, 0, 0], 'x', 10);
        },
        { jitter: 0.15 },
      ),
      // nip rollers pulling the filament from the reels into the heated head: a pair per mandrel, turning against
      // each other so that both surfaces move with the filament between them
      ...[-1, 1].map((side) =>
        moving(
          lines.map((z): V3 => [-0.37 + side * NIP.r * 1.15, NIP.y, z * 0.8]),
          { kind: 'spin', axis: 'z', speed: side * rollerSpeed(NIP.speed, NIP.r) },
          (b) => {
            b.cyl('metal', CHROME, NIP.r, 0.05, [0, 0, 0], 'z', 14);
            b.box('dark', DARK, [NIP.r * 1.9, 0.01, 0.052], [0, 0, 0]);
          },
        ),
      ),
      moving(
        range(3).map((i): V3 => [-0.1 + i * 0.42, 2.05, -0.8]),
        { kind: 'spin', axis: 'z', speed: rollerSpeed(NIP.speed, 0.18) },
        (b) => {
          b.reel('#7fcbdc', 0.18, 0.22, [0, 0, 0], 'z', '#7d8996');
          b.cyl('metal', IRON, 0.03, 0.34, [0, 0, -0.03], 'z', 8);
        },
      ),
      moving([1.55, 1.42, 0], { kind: 'spin', axis: 'z', speed: -1.8 }, (b) => {
        for (const z of lines) b.reel('#cfe9ef', 0.26, 0.36, [0, 0, z], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.04, 1.9, [0, 0, 0], 'z', 10);
      }),
    ],
    flows: [],
  };
}

/**
 * Metal element press: wire is cut, formed and set onto the tape in one stroke. Ram, guides, tape and die lie in one
 * plane, z = `tz`.
 */
export function metalElement(): MachineModel {
  const tz = 0.45;
  const px = 0.35;
  /** Top of the tape on the die, and the underside of the press head. */
  const tape = 1.322;
  const head = 1.925;
  /** Where the tape comes up out of the bed, and the roller it turns over. */
  const [tapeX, tapeR] = [-0.28, 0.055];
  const { step, wire } = METAL_FEED;
  /** The feed only turns while the press is clear. */
  const feed: [number, number] = [PRESS.feed, 1];
  return {
    beacon: [1.65, 2.75, -1.05],
    cycles: 12,
    step,
    ports: {
      input: port([-0.72, 1.49, tz], [1, 0, 0]),
      process: [px, tape, tz],
      under: true,
      output: port([1.43, 1.2, tz], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.feet(3.2, 2);
      b.body(PAINT.navy, [3.4, 0.8, 2.1], [0, 0.5, 0], 0.07);
      b.body(PAINT.orange, [3.44, 0.08, 2.14], [0, 0.93, 0], 0.03);
      // C-frame press
      b.body('#6b7683', [1.15, 1.75, 0.8], [0.35, 1.75, -0.55], 0.1);
      b.body('#6b7683', [1.15, 0.65, 1.5], [0.35, 2.25, -0.05], 0.1);
      b.body('#59636f', [0.9, 0.32, 0.95], [0.35, 1.1, tz - 0.1], 0.04);
      b.box('metal', STEEL, [0.7, 0.06, 0.7], [0.35, 1.28, tz]);
      b.bolts([0.35, 2.25, 0.71], 0.24, 6, 'z', 0.035);
      b.plate([0.35, 2.42, 0.71], 0.34);
      for (const s of [-0.28, 0.28]) {
        b.cyl('metal', CHROME, 0.04, head - 1.28, [px + s, (head + 1.28) / 2, tz], 'y', 12);
        // guide bushings at the top of the columns, collars at the die
        b.cyl('metal', IRON, 0.065, 0.16, [px + s, head + 0.02, tz], 'y', 14);
        b.cyl('metal', IRON, 0.06, 0.05, [px + s, 1.335, tz], 'y', 14);
      }
      // lower die and stripper, with the tape guide the feed gripper runs on
      b.box('dark', '#3d4650', [0.4, 0.03, 0.32], [px, 1.3, tz]);
      for (const s of [-1, 1])
        b.box('metal', STEEL, [0.42, 0.025, 0.05], [px - 0.38, tape - 0.03, tz + s * 0.17]);
      // wire decoiler and straightener
      b.box('paint', PAINT.slate, [0.14, 0.95, 0.14], [-1.35, 1.35, tz - 0.4]);
      b.body('#59636f', [0.5, 0.34, 0.2], [-0.56, 1.42, tz - 0.1], 0.03);
      b.rod('metal', BRASS, 0.016, [-1.02, 2.11, tz + 0.02], [-0.72, 1.49, tz + 0.02]);
      b.rod('metal', BRASS, 0.016, [-0.72, 1.49, tz + 0.02], [-0.3, 1.49, tz + 0.02]);
      b.rod('metal', BRASS, 0.016, [-0.3, 1.49, tz + 0.02], [px - 0.14, tape + 0.02, tz]);
      // plain tape comes up out of the bed, over a roller and into the die...
      b.box('dark', '#10161e', [0.07, 0.006, 0.32], [tapeX, 0.972, tz]);
      b.ribbon(
        'tape',
        LINE.metal.tape,
        [
          [tapeX, 0.97, tz],
          [tapeX, tape - tapeR, tz],
          ...arcZ(tz, tapeX + tapeR, tape - tapeR, tapeR, PI, PI / 2, 4),
          [px, tape, tz],
        ],
        0.26,
        'z',
      );
      // ...and leaves it with elements on, over the top roller
      b.ribbon(
        'chainMetal',
        LINE.metal.tape,
        [
          [px, tape, tz],
          [px + 0.3, tape, tz],
          [0.8, 1.48, tz],
          [1.03, 1.85, tz],
          ...arcZ(tz, 1.12, 1.84, 0.09, PI * 0.9, 0, 5),
          [1.21, 1.3, tz],
          ...arcZ(tz, 1.43, 1.2, 0.2, PI * 0.8, PI * 0.2, 5),
        ],
        0.26,
        'z',
      );
      for (const dz of [-0.24, 0.24]) {
        b.box('metal', STEEL, [0.07, 1.0, 0.05], [1.12, 1.42, tz + dz]);
        b.box('metal', STEEL, [0.07, 0.36, 0.05], [1.43, 1.1, tz + dz]);
      }
      b.cabinet(-1.25, -0.8, 0.75, 1.75, 0.4);
      b.body(PAINT.yellow, [0.16, 1.0, 1.0], [0.99, 2.1, -0.6], 0.05);
      // drive motor on the frame, behind the belt guard, and the cabling to it from the cabinet
      b.motor(0.6, 2.78, -0.62, 'x', 0.7);
      b.cableTray(
        [
          [-1.25, 1.9, -0.85],
          [-0.3, 1.9, -0.85],
        ],
        0.16,
      );
      b.fine(() =>
        b.cable('#20262e', 0.02, [
          [-0.3, 1.93, -0.85],
          [-0.15, 2.4, -0.8],
          [0.4, 2.62, -0.62],
        ]),
      );
      b.guard(1.2, 0.9, 0.4, [0.2, 0, 0.9], 0.96);
      b.hazard([1.6, 0.1, 0.02], [-0.6, 0.86, 1.07]);
      b.screenUnit([-1.2, 1.3, 1.05], 0);
      b.box('metal', IRON, [0.08, 0.3, 0.08], [-1.2, 1.05, 1.0]);
    }),
    moving: [
      press([px, tape, tz], { axis: 'y', stroke: -0.2, guide: head }, (b) => {
        b.box('metal', CHROME, [0.2, 0.12, 0.2], [0, 0.06, 0]);
        b.body(PAINT.orange, [0.68, 0.26, 0.4], [0, 0.24, 0], 0.03);
        b.cyl('metal', STEEL, 0.13, 0.58, [0, 0.65, 0], 'y', 18);
        // bushings riding on the columns
        for (const s of [-0.28, 0.28]) b.cyl('metal', IRON, 0.06, 0.2, [s, 0.24, 0], 'y', 14);
      }),
      // gripper feed: forward one step while the press is clear, back while the stripper holds the tape
      keyed(
        [px - 0.42, tape + 0.035, tz],
        'x',
        [
          { t: 0, at: [step, 0, 0] },
          { t: PRESS.start, at: [step, 0, 0] },
          { t: PRESS.bottom, at: [0, 0, 0] },
          { t: PRESS.feed, at: [0, 0, 0] },
          { t: 1, at: [step, 0, 0] },
        ],
        (b) => {
          b.body(PAINT.yellow, [0.16, 0.07, 0.4], [0, 0, 0], 0.015);
          b.box('dark', DARK, [0.1, 0.03, 0.3], [0, -0.035, 0]);
        },
      ),
      // wire decoiler: turns by the wire drawn in each stroke
      turning([-1.35, 1.82, tz], 'z', -wire / (2 * PI * 0.44), feed, (b) => {
        b.reel(BRASS, 0.44, 0.3, [0, 0, 0], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.05, 0.7, [0, 0, -0.2], 'z', 12);
      }),
      moving([1.15, 2.1, -0.6], { kind: 'spin', axis: 'x', speed: 15 }, (b) => {
        b.cyl('metal', IRON, 0.44, 0.12, [0, 0, 0], 'x', 28);
        b.box('paint', PAINT.yellow, [0.13, 0.8, 0.08], [0, 0, 0]);
        b.box('metal', STEEL, [0.13, 0.08, 0.8], [0, 0, 0]);
      }),
      // take-up and the roller over the top: as far as the chain moves
      turning([1.43, 1.2, tz], 'z', -step / (2 * PI * 0.2), feed, (b) => {
        b.reel(LINE.metal.tape, 0.19, 0.3, [0, 0, 0], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.03, 0.52, [0, 0, 0], 'z', 10);
      }),
      turning([1.12, 1.84, tz], 'z', -step / (2 * PI * 0.09), feed, (b) => {
        b.cyl('metal', CHROME, 0.085, 0.5, [0, 0, 0], 'z', 14);
        b.box('dark', DARK, [0.172, 0.015, 0.46], [0, 0, 0]);
      }),
      turning([tapeX + tapeR, tape - tapeR, tz], 'z', -step / (2 * PI * tapeR), feed, (b) => {
        b.cyl('metal', CHROME, tapeR - 0.004, 0.34, [0, 0, 0], 'z', 14);
        b.box('dark', DARK, [tapeR * 2, 0.012, 0.33], [0, 0, 0]);
      }),
      // straightener rolls under the wire
      turning(
        [
          [-0.62, 1.42, tz + 0.02],
          [-0.5, 1.42, tz + 0.02],
          [-0.38, 1.42, tz + 0.02],
        ],
        'z',
        -wire / (2 * PI * 0.055),
        feed,
        (b) => {
          b.cyl('metal', CHROME, 0.055, 0.06, [0, 0, 0], 'z', 14);
          b.box('dark', DARK, [0.09, 0.02, 0.07], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}

/** Pellet dryer and feeder for the moulding machines. */
export function pelletFeeder(): MachineModel {
  return {
    beacon: [1.45, 2.6, 1.35],
    ports: {
      input: port([-1.15, 1.0, 1.35], [0, 1, 0]),
      process: [0, 2.8, 0.95],
      output: port([0.7, 0.6, 0], [1, 0, 0]),
    },
    fixed: build((b) => {
      b.box('dark', '#59636f', [3.1, 0.08, 3.1], [0, 0.04, 0]);
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          b.box('paint', PAINT.slate, [0.14, 2.35, 0.14], [x * 0.8, 1.2, z * 0.8]);
          b.box('dark', '#39424d', [0.3, 0.04, 0.3], [x * 0.8, 0.1, z * 0.8]);
        }
      for (const z of [-0.8, 0.8]) b.box('paint', PAINT.slate, [1.6, 0.1, 0.1], [0, 2.2, z]);
      for (const x of [-0.8, 0.8]) b.box('paint', PAINT.slate, [0.1, 0.1, 1.6], [x, 2.2, 0]);
      b.cone('metal', '#dbe2e9', 0.95, 0.18, 1.1, [0, 1.7, 0], 30);
      b.cyl('metal', '#dbe2e9', 0.95, 1.4, [0, 2.95, 0], 'y', 32);
      b.dome('metal', '#dbe2e9', 0.95, [0, 3.65, 0], undefined, 0.45);
      for (const y of [2.35, 3.55]) b.ring('metal', '#9aa5b1', 0.955, 0.035, [0, y, 0], [PI / 2, 0, 0]);
      // level glass with pellets
      b.box('dark', '#20262e', [0.32, 1.0, 0.1], [0, 2.95, 0.93]);
      b.box('paint', '#e7edf1', [0.22, 0.62, 0.02], [0, 2.78, 0.985]);
      b.box('glass', '#bfe6f5', [0.24, 0.9, 0.02], [0, 2.95, 0.99]);
      // vacuum loader
      b.cyl('metal', '#aab4bf', 0.28, 0.4, [0.35, 4.1, 0], 'y', 22);
      b.pipe(
        '#8fb7d6',
        0.07,
        [
          [0.35, 4.15, 0.2],
          [0.35, 4.15, 1.35],
          [-1.15, 4.15, 1.35],
          [-1.15, 0.9, 1.35],
        ],
        'glass',
      );
      b.pipe('#b9c4ce', 0.08, [
        [0, 1.1, 0],
        [0, 0.6, 0],
        [1.5, 0.6, 0],
        [1.5, 1.6, 0],
        [1.5, 1.6, -1.5],
      ]);
      b.valve([0.7, 0.6, 0], 'x', true, 0.08);
      // desiccant dryer unit
      b.body(PAINT.navy, [0.8, 1.15, 0.8], [1.15, 0.65, -1.1], 0.05);
      b.cyl('metal', '#dbe2e9', 0.18, 0.9, [1.0, 1.65, -1.1], 'y', 18);
      b.cyl('metal', '#dbe2e9', 0.18, 0.9, [1.38, 1.65, -1.1], 'y', 18);
      // bag station
      b.body('#c9d1d8', [0.8, 0.8, 0.7], [-1.15, 0.5, 1.2], 0.05);
      for (const [x, z, y] of [
        [-1.15, -1.0, 0.2],
        [-1.15, -1.0, 0.42],
        [-1.1, -0.98, 0.64],
      ] as const)
        b.body('#e9edf0', [0.7, 0.2, 0.5], [x, y + 0.02, z], 0.08, 'fabric');
      b.ladder([-0.4, 0.08, 1.05], 3.4, 0.4);
      b.panel(1.35, 1.3, 0);
    }),
    moving: [
      moving([0, 1.15, 0], { kind: 'spin', axis: 'y', speed: 3 }, (b) => {
        b.cyl('paint', PAINT.orange, 0.2, 0.1, [0, 0, 0], 'y', 16);
        b.box('paint', PAINT.orange, [0.5, 0.08, 0.1], [0, 0, 0]);
      }),
      moving([1.19, 1.25, -0.82], { kind: 'spin', axis: 'y', speed: 9 }, (b) => {
        for (const k of range(3))
          b.box('metal', STEEL, [0.22, 0.02, 0.05], [0, 0, 0], [0.3, (k * PI) / 3, 0]);
      }),
    ],
    flows: [
      flow(
        [
          [-1.15, 1.0, 1.35],
          [-1.15, 4.15, 1.35],
          [0.35, 4.15, 1.35],
          [0.35, 4.15, 0.25],
        ],
        14,
        1.1,
        (b) => b.box('paint', '#f3f7fa', [0.05, 0.06, 0.05], [0, 0, 0]),
      ),
    ],
  };
}

/**
 * Injection moulding: elements are moulded directly onto the tape. The moving platen rides on the four tie bars and
 * closes on the tape, which hangs in front of the fixed half of the mould.
 */
export function molding(): MachineModel {
  /** Where the mould halves meet, and the end of the clamping cylinder. */
  const face = -0.45;
  const cylinder = -1.75;
  /** Take-up reel in front of the bed: height, distance, radius. */
  const take = { y: 0.46, z: 1.12, r: 0.21 };
  return {
    beacon: [3.0, 2.6, -1.0],
    cycles: 4,
    step: MOLD_STEP,
    ports: {
      input: port([2.15, 2.55, -0.1], [0, -1, 0]),
      process: [face, 1.55, -0.1],
      output: port([face, take.y + 0.2, take.z], [0, 0, 1]),
    },
    fixed: build((b) => {
      b.feet(5.8, 1.9);
      b.body(PAINT.white, [6.3, 0.8, 1.9], [0, 0.55, -0.1], 0.08);
      b.body('#2f8f4a', [6.34, 0.12, 1.94], [0, 0.3, -0.1], 0.03);
      b.fine(() => [1.0, 2.0].forEach((x) => b.louvre(0.8, 0.35, [x, 0.65, 0.86])));
      // injection side: heated barrel, hopper, hydraulics
      b.cyl('metal', '#b9c4ce', 0.22, 2.2, [1.35, 1.5, -0.1], 'x', 22);
      for (const i of range(5)) {
        b.cyl('paint', '#a86a33', 0.27, 0.26, [0.55 + i * 0.36, 1.5, -0.1], 'x', 22);
        b.fine(() =>
          b.cable('#c9302c', 0.014, [
            [0.55 + i * 0.36, 1.77, -0.1],
            [0.6 + i * 0.36, 1.9, -0.4],
            [0.6 + i * 0.36, 1.0, -0.75],
          ]),
        );
      }
      b.body(PAINT.slate, [0.95, 0.85, 1.1], [2.6, 1.4, -0.1], 0.06);
      b.cone('metal', STEEL, 0.42, 0.14, 0.6, [2.15, 2.1, -0.1], 24);
      b.cyl('glass', '#bfe6f5', 0.42, 0.3, [2.15, 2.55, -0.1], 'y', 24);
      b.cyl('paint', '#f3f7fa', 0.38, 0.16, [2.15, 2.46, -0.1], 'y', 20);
      for (const z of [-0.45, 0.25]) b.cyl('metal', CHROME, 0.07, 1.6, [1.5, 1.2, z], 'x', 14);
      // clamp side: platens, tie bars, toggle
      b.body('#39424d', [0.32, 1.3, 1.45], [-0.02, 1.55, -0.1], 0.05);
      b.body('#39424d', [0.32, 1.3, 1.45], [-2.75, 1.55, -0.1], 0.05);
      for (const y of [1.12, 1.98])
        for (const z of [-0.68, 0.48]) {
          b.cyl('metal', CHROME, 0.075, 2.95, [-1.4, y, z], 'x', 16);
          b.cyl('metal', IRON, 0.12, 0.14, [-2.98, y, z], 'x', 6);
        }
      b.body('#5f7486', [0.28, 0.8, 0.9], [-0.3, 1.55, -0.1], 0.03, 'metal');
      b.cyl('paint', '#4b5765', 0.24, cylinder + 2.6, [(cylinder - 2.6) / 2, 1.55, -0.1], 'x', 22);
      b.cyl('metal', IRON, 0.27, 0.08, [cylinder - 0.04, 1.55, -0.1], 'x', 22);
      // tape threaded down through the mould
      for (const dz of [-0.3, 0.1]) {
        b.ribbon(
          'tape',
          LINE.vislon.tape,
          [
            [-0.72, 2.6, dz],
            [-0.5, 2.3, dz],
            [face, 2.1, dz],
            [face, 1.55, dz],
          ],
          0.24,
          'z',
        );
        b.ribbon(
          'chain',
          LINE.vislon.tape,
          [
            [face, 1.55, dz],
            [face, 0.95, dz],
          ],
          0.24,
          'z',
        );
      }
      // the two chains go down into the bed, come out of its front over a roller, and are wound up
      b.box('dark', '#10161e', [0.06, 0.006, 0.8], [face, 0.952, -0.1]);
      b.box('dark', '#10161e', [0.8, 0.08, 0.008], [face, 0.82, 0.852]);
      for (const dx of [-0.2, 0.2])
        b.ribbon(
          'chain',
          LINE.vislon.tape,
          [
            [face + dx, 0.825, 0.84],
            ...arcX(face + dx, 0.775, 0.95, 0.05, PI / 2, 0.15, 4),
            [face + dx, take.y + take.r + 0.005, take.z - 0.05],
            [face + dx, take.y + take.r + 0.005, take.z],
          ],
          0.24,
          'x',
        );
      for (const s of [-1, 1]) {
        b.box('metal', STEEL, [0.04, 0.06, 0.16], [face + s * 0.44, 0.775, 0.92]);
        b.box(
          'paint',
          PAINT.slate,
          [0.06, take.y + 0.08, 0.14],
          [face + s * 0.5, (take.y + 0.08) / 2, take.z],
        );
        b.box('dark', '#39424d', [0.14, 0.03, 0.3], [face + s * 0.5, 0.015, take.z]);
      }
      for (const z of [-0.62, 0.42]) b.box('metal', STEEL, [0.07, 0.62, 0.07], [-0.95, 2.45, z]);
      for (const z of [-0.62, 0.42]) b.box('metal', STEEL, [1.2, 0.07, 0.07], [-0.5, 2.2, z]);
      // guarding
      b.box('glass', '#b9dfee', [2.5, 1.25, 0.012], [-1.4, 1.6, 0.8]);
      for (const x of [-2.65, -1.4, -0.15]) b.box('metal', STEEL, [0.05, 1.3, 0.05], [x, 1.6, 0.8]);
      for (const y of [0.97, 2.25]) b.box('metal', STEEL, [2.55, 0.05, 0.05], [-1.4, y, 0.8]);
      b.box('paint', '#c9302c', [0.08, 0.14, 0.05], [-0.3, 2.1, 0.83]);
      b.hazard([1.6, 0.1, 0.02], [-1.9, 0.86, 0.87]);
      b.pipe(
        '#2f74a8',
        0.05,
        [
          [-0.02, 2.2, -0.8],
          [-0.02, 2.2, -1.2],
          [2.6, 2.2, -1.2],
          [2.6, 0.2, -1.2],
        ],
        'paint',
      );
      b.screenUnit([0.9, 1.35, 0.95], 0);
      b.box('metal', IRON, [0.08, 0.4, 0.08], [0.9, 1.1, 0.86]);
    }),
    moving: [
      press([face - 0.002, 1.55, -0.1], { axis: 'x', stroke: 0.4, guide: cylinder }, (b) => {
        b.box('metal', '#5f7486', [0.28, 0.8, 0.9], [-0.14, 0, 0]);
        b.body('#39424d', [0.3, 1.2, 1.4], [-0.43, 0, 0], 0.05);
        b.cyl('metal', CHROME, 0.13, 0.95, [-1.05, 0, 0], 'x', 18);
        for (const y of [-0.43, 0.43])
          for (const z of [-0.58, 0.58]) b.cyl('metal', IRON, 0.11, 0.36, [-0.43, y, z], 'x', 14);
      }),
      // screw drive: turns to take in the next shot, once the mould is filled and while it opens
      turning([3.1, 1.4, -0.1], 'x', 3, [PRESS.lift, PRESS.top], (b) => {
        b.cyl('metal', '#8e99a6', 0.26, 0.08, [0, 0, 0], 'x', 20);
        b.box('paint', PAINT.yellow, [0.09, 0.44, 0.06], [0, 0, 0]);
      }),
      // tape reel: lets out one step of tape while the mould is open
      turning([-0.95, 2.6, -0.1], 'z', -MOLD_STEP / (2 * PI * 0.22), [PRESS.feed, 1], (b) => {
        b.reel(LINE.vislon.tape, 0.22, 0.8, [0, 0, 0], 'z', '#7d8996');
        b.cyl('metal', IRON, 0.04, 1.1, [0, 0, 0], 'z', 10);
      }),
      // the moulded chain is wound up by the same length
      turning([face, take.y, take.z], 'x', MOLD_STEP / (2 * PI * take.r), [PRESS.feed, 1], (b) => {
        b.reel(LINE.vislon.tape, take.r, 0.8, [0, 0, 0], 'x', '#7d8996');
        b.cyl('metal', IRON, 0.035, 1.02, [0, 0, 0], 'x', 10);
      }),
      turning([face, 0.775, 0.95], 'x', MOLD_STEP / (2 * PI * 0.05), [PRESS.feed, 1], (b) => {
        b.cyl('metal', CHROME, 0.047, 0.84, [0, 0, 0], 'x', 14);
        b.box('dark', DARK, [0.82, 0.012, 0.1], [0, 0, 0]);
      }),
    ],
    flows: [],
  };
}
