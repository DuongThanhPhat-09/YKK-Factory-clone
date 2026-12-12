import { arcX, range, type V3 } from '../kit';
import { WEB_SPEED } from '../materials/surfaces';
import { rollerSpeed } from './motion';
import { build, CHROME, DARK, IRON, type MachineModel, moving, PAINT, PI, port, STEEL, TAPE } from './types';

/*
 * Conceptual equipment, drawn from the general principle of each process step and not from any real product.
 * Local axes: x = width, y = up, z = depth with the operator at +z. The origin is on the floor.
 */
const YARN = '#ece4d0';
const YARNS = [YARN, '#f6f1e6', '#d4e2e7', '#e5d6c6'];
const FLANGE = '#4f7f9a';

/**
 * One weaving cycle of the loom, the same for every part, so that they stay in step however fast the machine runs and
 * stop together. Per pick: the heddles cross and the reed beats the last weft up to the fell (t = 0), then the shed
 * opens fully, the reed is back and the needle lays the next weft across (t = 1/2 pick). The heddles take two picks to
 * go up and down, one shed each way. Conceptual timing for the picture, not a machine specification.
 */
export const PICK_HZ = 3;
export const SHED_HZ = PICK_HZ / 2;
export const REED_PHASE = PI / 2;
export const NEEDLE_PHASE = PI / 2;
/** How far each heddle frame lifts and lowers its warp ends. */
export const SHED_AMP = 0.11;
/** Speed of the woven tape, as the tape is drawn scrolling, and of the warp, a little more for the crimp. */
export const TAPE_SPEED = WEB_SPEED.tape;
const CRIMP = 1.08;

/** The warp in the weaving zone: the lease rod it comes over, the heddle eyes, the fell where the tape is formed. */
export const WARP = { y: 1.5, lease: -0.7, eye: -0.36, fell: 0.24 } as const;

/** Narrow-tape loom: warp beams at the back, heddles and reed in the middle, take-up and reels in front. */
export function loom(): MachineModel {
  const lanes = range(8).map((i) => -1.575 + i * 0.45);
  const ends = 10;
  const spacing = 0.22 / (ends - 1);
  const endX = (k: number) => -0.11 + k * spacing;
  return {
    beacon: [2.12, 2.95, -1.05],
    ports: {
      input: { ...port([0, 1.5, -1.0], [0, 0, 1]), back: true },
      process: [0, WARP.y, WARP.fell],
      output: port([0, 1.0, 1.1], [0, 0, 1]),
    },
    fixed: build((b) => {
      // ---- end frames: cast bodies with covers, inspection plates and vents
      for (const s of [-1, 1]) {
        b.body(PAINT.white, [0.36, 1.4, 2.5], [s * 2.08, 0.9, 0.05], 0.1);
        b.body(PAINT.white, [0.32, 0.6, 1.3], [s * 2.08, 1.78, -0.15], 0.1);
        b.body(PAINT.teal, [0.39, 0.16, 2.52], [s * 2.08, 1.3, 0.05], 0.04);
        b.body(DARK, [0.4, 0.22, 2.4], [s * 2.08, 0.2, 0.05], 0.03, 'dark');
        b.fine(() => {
          b.body(PAINT.grey, [0.02, 0.5, 0.8], [s * 2.27, 0.75, 0.5], 0.008);
          for (const k of range(6))
            b.box('dark', DARK, [0.02, 0.018, 0.5], [s * 2.27, 0.6 + k * 0.06, -0.55]);
          b.bolts([s * 2.28, 0.75, 0.5], 0.3, 6, 'x', 0.022);
        });
      }
      b.feet(4.15, 2.3);
      for (const z of [-1.05, 1.0]) b.box('paint', PAINT.slate, [4.0, 0.2, 0.16], [0, 0.34, z]);
      b.box('metal', STEEL, [3.9, 0.04, 1.5], [0, 0.22, 0.1]); // drip tray
      b.box('paint', PAINT.slate, [3.9, 0.14, 0.5], [0, 1.14, 0.42]); // breast beam

      // ---- arch that carries the heddle frames
      for (const s of [-1, 1]) {
        b.box('paint', PAINT.slate, [0.12, 0.95, 0.85], [s * 1.9, 1.9, -0.36]);
        b.box('metal', STEEL, [0.08, 1.15, 0.08], [s * 1.95, 2.4, 0.28]);
      }
      b.body(PAINT.teal, [3.95, 0.24, 0.7], [0, 2.4, -0.36], 0.06);
      b.box('glow', '#e8f4ff', [3.2, 0.03, 0.06], [0, 2.265, -0.06]); // work light
      b.plate([-1.3, 2.42, 0.0], 0.4);
      b.fine(() => b.box('glow', '#cfeaf2', [0.9, 0.05, 0.008], [1.1, 2.42, -0.005]));

      // ---- weft creel on top
      for (const z of [-0.75, 0.28]) b.box('metal', STEEL, [4.0, 0.06, 0.06], [0, 2.95, z]);
      for (const s of [-1, 1]) {
        b.box('metal', STEEL, [0.06, 0.5, 0.06], [s * 1.95, 2.72, -0.75]);
        b.box('metal', STEEL, [0.06, 0.06, 1.0], [s * 1.95, 2.95, -0.24]);
      }
      b.screen('#aab4bf', 3.95, 1.0, [0, 2.94, -0.24], 'y');
      lanes.forEach((x, i) => {
        for (const z of [-0.52, 0.0]) {
          b.bobbin(YARNS[(i + (z < -0.3 ? 1 : 0)) % 3]!, [x, 3.12, z], 0.14, 0.3);
          b.thread('#f7f3ea', [
            [x, 3.29, z],
            [x + 0.03, 2.78, 0.36],
            [x + 0.14, 1.62, 0.3],
          ]);
        }
      });
      b.rod('metal', '#d6dde4', 0.02, [-1.95, 2.78, 0.36], [1.95, 2.78, 0.36]);
      b.fine(() => lanes.forEach((x) => b.ring('metal', CHROME, 0.03, 0.008, [x + 0.03, 2.75, 0.36])));

      // ---- warp: from the beams, over the guide rollers to the lease rods. From there to the fell it moves with the
      // heddles (see moving).
      const shown = [4, 8, 10][b.lod]!;
      for (const x of lanes)
        for (const k of range(ends)) {
          if (k % Math.round(ends / shown) !== 0 && b.lod < 2) continue;
          const dx = endX(k);
          const low = k % 2 === 0;
          // off the beam and over its guide roller, along the common tangent
          b.thread(
            YARN,
            low
              ? [
                  [x + dx * 1.5, 1.106, -1.617],
                  [x + dx * 1.3, 1.494, -1.014],
                  [x + dx * 1.28, 1.502, -0.978],
                  [x + dx, WARP.y, WARP.lease],
                ]
              : [
                  [x + dx * 1.5, 1.968, -1.48],
                  [x + dx * 1.3, 2.062, -0.992],
                  [x + dx * 1.28, 2.034, -0.926],
                  [x + dx, WARP.y, WARP.lease],
                ],
          );
        }
      // lease rods, and their brackets
      for (const dy of [-0.025, 0.025])
        b.rod('metal', CHROME, 0.012, [-1.9, WARP.y + dy, WARP.lease], [1.9, WARP.y + dy, WARP.lease]);
      for (const s of [-1, 1])
        b.box('paint', PAINT.slate, [0.06, 0.16, 0.08], [s * 1.92, WARP.y, WARP.lease]);

      // ---- one weaving head per tape
      for (const x of lanes) {
        b.body(PAINT.navy, [0.3, 0.2, 0.34], [x, 1.24, 0.42], 0.03);
        b.box('metal', STEEL, [0.34, 0.03, 0.3], [x, 1.36, 0.45]);
        b.fine(() => {
          b.cyl('metal', CHROME, 0.035, 0.2, [x + 0.16, 1.45, 0.36], 'y', 10);
          b.box('glow', '#37c08c', [0.03, 0.03, 0.01], [x - 0.1, 1.27, 0.595]);
          b.box('paint', '#b8352f', [0.04, 0.02, 0.01], [x + 0.06, 1.27, 0.595]);
        });
      }
      // ---- woven tapes: fell, front roller, take-up nip, then down to the reels
      for (const x of lanes)
        b.ribbon(
          'tape',
          TAPE,
          [
            [x, 1.5, 0.28],
            [x, 1.44, 0.82],
            ...arcX(x, 1.32, 0.94, 0.078, PI * 0.75, -PI * 0.1),
            [x, 1.1, 0.92],
            ...arcX(x, 1.02, 1.0, 0.088, PI, PI * 1.6),
            [x, 0.86, 1.26],
            ...arcX(x, 0.58, 1.34, 0.232, PI * 0.6, PI * 0.1),
          ],
          0.22,
          'x',
        );

      // ---- safety: hinged front shields and light curtains
      for (const s of [-1, 1]) {
        b.box('metal', STEEL, [0.03, 0.75, 0.03], [s * 1.86, 1.95, 0.72]);
        b.body(PAINT.yellow, [0.09, 0.95, 0.12], [s * 2.1, 1.75, 1.2], 0.02);
        b.box('dark', '#10161e', [0.1, 0.8, 0.03], [s * 2.06, 1.75, 1.26]);
      }
      b.box('glass', '#b9dfee', [3.7, 0.66, 0.012], [0, 1.95, 0.72]);
      for (const y of [1.6, 2.3]) b.box('metal', STEEL, [3.75, 0.03, 0.03], [0, y, 0.72]);

      // ---- drive: motor, belt guard, gearbox, lint extraction
      b.motor(-2.1, 0.5, -1.42, 'z', 1.15);
      b.body(PAINT.yellow, [0.08, 0.9, 0.62], [-2.3, 0.82, -0.95], 0.03);
      b.body(PAINT.slate, [0.3, 0.45, 0.4], [2.08, 0.6, -1.4], 0.05);
      b.pipe('#aab4bf', 0.12, [
        [-1.9, 2.62, -1.0],
        [2.2, 2.62, -1.0],
        [2.2, 2.62, -1.68],
        [2.2, 0.06, -1.68],
      ]);
      b.fine(() => lanes.forEach((x) => b.rod('metal', '#aab4bf', 0.035, [x, 2.6, -1.0], [x, 2.2, -0.75])));

      // ---- bearings of the front reels and of the upper yarn roller
      for (const s of [-1, 1]) {
        b.body(PAINT.slate, [0.18, 0.26, 0.4], [s * 1.98, 0.58, 1.28], 0.03);
        b.box('paint', PAINT.slate, [0.12, 0.14, 0.42], [s * 1.9, 2.0, -0.87]);
      }

      // ---- beam stands
      for (const x of [-1.98, 0, 1.98]) {
        b.box('paint', PAINT.slate, [0.09, 1.95, 0.12], [x, 0.98, -1.75]);
        b.box('paint', PAINT.slate, [0.09, 0.1, 0.4], [x, 0.78, -1.58]);
        b.box('paint', PAINT.slate, [0.09, 0.1, 0.4], [x, 1.66, -1.58]);
      }
      b.pendant(2.12, 0.9, 2.35, 0.2, 0.5);
      b.cable('#20262e', 0.025, [
        [2.2, 0.5, 1.0],
        [2.4, 0.2, 1.3],
        [2.42, 0.03, 0.2],
        [2.35, 0.03, -1.6],
      ]);
    }),
    moving: [
      // warp beams, two rows
      moving(
        [0, 0.8, -1.42],
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED * CRIMP, 0.36) },
        (b) => {
          b.cyl('metal', IRON, 0.05, 4.0, [0, 0, 0], 'x', 12);
          for (const x of [-1.46, -0.49, 0.49, 1.46]) b.reel(YARN, 0.36, 0.89, [x, 0, 0], 'x', FLANGE);
        },
      ),
      moving(
        [0, 1.66, -1.42],
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED * CRIMP, 0.31) },
        (b) => {
          b.cyl('metal', IRON, 0.05, 4.0, [0, 0, 0], 'x', 12);
          for (const x of [-1.46, -0.49, 0.49, 1.46]) b.reel('#f6f1e6', 0.31, 0.89, [x, 0, 0], 'x', FLANGE);
        },
      ),
      // yarn guide rollers
      moving(
        [
          [0, 1.44, -0.98],
          [0, 2.0, -0.98],
        ],
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED * CRIMP, 0.06) },
        (b) => {
          b.cyl('metal', '#d6dde4', 0.06, 3.85, [0, 0, 0], 'x', 14);
          b.box('dark', IRON, [3.6, 0.02, 0.124], [0, 0, 0]);
        },
      ),
      // heddle frames, alternating: each lifts the ends it carries while the next one lowers its own. Eyes at WARP.y.
      moving(
        range(6).map((i): V3 => [0, WARP.y - 0.07, -0.62 + i * 0.105]),
        { kind: 'slide', axis: 'y', amp: SHED_AMP, hz: SHED_HZ },
        (b) => {
          for (const y of [-0.36, 0.5]) b.box('metal', '#d9dfe5', [3.6, 0.06, 0.03], [0, y, 0]);
          for (const s of [-1, 1]) b.box('metal', '#d9dfe5', [0.05, 0.92, 0.03], [s * 1.8, 0.07, 0]);
          for (const x of lanes)
            for (const k of range([2, 5, 6][b.lod]!))
              b.box('metal', '#8f9ba8', [0.008, 0.84, 0.008], [x - 0.1 + k * 0.04, 0.07, 0]);
        },
        { stagger: PI },
      ),
      // the warp ends from the lease rods to the heddle eyes, and on to the fell: they open the shed with the heddles.
      // Even ends go with the first frames, odd ends with the others, half a shed cycle apart.
      ...shedEnds(lanes, ends, endX, spacing),
      // reed, beating up the weft at the fell when the heddles cross
      moving([0, 0.95, 0.1], { kind: 'swing', axis: 'x', amp: 0.09, hz: PICK_HZ, phase: REED_PHASE }, (b) => {
        for (const s of [-1, 1]) b.box('metal', IRON, [0.06, 0.6, 0.08], [s * 1.86, 0.3, 0]);
        b.box('metal', CHROME, [3.78, 0.06, 0.05], [0, 0.74, 0]);
        b.box('metal', IRON, [3.78, 0.1, 0.08], [0, 0.44, 0]);
        for (const x of lanes)
          for (const k of range([3, 7, 9][b.lod]!))
            b.box('metal', CHROME, [0.008, 0.28, 0.03], [x - 0.12 + k * 0.03, 0.6, 0]);
      }),
      // weft needles
      moving(
        lanes.map((x): V3 => [x + 0.2, 1.53, 0.4]),
        // across the open shed half a pick after the beat
        { kind: 'swing', axis: 'y', amp: 0.55, hz: PICK_HZ, phase: NEEDLE_PHASE },
        (b) => {
          b.cyl('metal', CHROME, 0.03, 0.08, [0, 0, 0], 'y', 10);
          b.box('metal', '#f3f5f7', [0.24, 0.015, 0.02], [-0.12, 0, -0.06], [0, 0.45, 0]);
        },
      ),
      // take-up rollers
      moving(
        [
          [0, 1.32, 0.94],
          [0, 1.02, 1.0],
        ],
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED, 0.07) },
        (b) => {
          b.cyl('dark', '#3f4650', 0.07, 3.84, [0, 0, 0], 'x', 16);
          for (const x of lanes) b.box('metal', '#8f9ba8', [0.02, 0.142, 0.03], [x + 0.2, 0, 0]);
        },
      ),
      // collection reels
      moving([0, 0.58, 1.34], { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED, 0.225) }, (b) => {
        b.cyl('metal', IRON, 0.045, 3.85, [0, 0, 0], 'x', 12);
        for (const x of lanes) b.reel(TAPE, 0.225, 0.26, [x, 0, 0], 'x', FLANGE);
      }),
      // drive pulleys outside the belt guard
      moving(
        [
          [-2.37, 1.06, -0.95],
          [-2.37, 0.62, -0.95],
        ],
        { kind: 'spin', axis: 'x', speed: 8 },
        (b) => {
          b.cyl('metal', IRON, 0.18, 0.05, [0, 0, 0], 'x', 18);
          b.box('metal', CHROME, [0.06, 0.32, 0.05], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}

/**
 * The warp ends in the shed. Each end is two straight lengths: from the lease rod to the heddle eye, turning about the
 * rod, and from the eye to the fell, turning about the fell. Both turn with the heddle that carries the end, so that
 * they cross at its eye however far it has lifted: the eye of a heddle that slides SHED_AMP sin(...) is reached by a
 * length L turned by asin(SHED_AMP sin(...) / L), which for these small angles is SHED_AMP / L sin(...).
 */
/** Each length runs a little through the eye, so that they still meet where the turns take them apart along the warp. */
export const EYE_LAP = 0.02;

function shedEnds(lanes: number[], ends: number, endX: (k: number) => number, spacing: number) {
  const back = WARP.eye - WARP.lease;
  const front = WARP.fell - WARP.eye;
  const draw = (from: number, to: number) => (b: import('../kit').Builder) => {
    for (const x of lanes)
      for (let k = 0; k < ends; k += 2)
        b.thread(
          YARN,
          [
            [x + endX(k), 0, from],
            [x + endX(k), 0, to],
          ],
          0.004,
        );
  };
  // Two copies, the second one end further along for the odd ends, half a cycle later.
  const at = (z: number): V3[] => [
    [0, WARP.y, z],
    [spacing, WARP.y, z],
  ];
  return [
    moving(
      at(WARP.lease),
      { kind: 'swing', axis: 'x', amp: -Math.asin(SHED_AMP / back), hz: SHED_HZ },
      draw(0, back + EYE_LAP),
      {
        stagger: PI,
      },
    ),
    moving(
      at(WARP.fell),
      { kind: 'swing', axis: 'x', amp: Math.asin(SHED_AMP / front), hz: SHED_HZ },
      draw(-front - EYE_LAP, 0),
      {
        stagger: PI,
      },
    ),
  ];
}

/** Spool rack that feeds prepared yarn to the looms. */
export function yarnCreel(): MachineModel {
  const tiers = [0.62, 1.4, 2.18, 2.9];
  const columns = range(9).map((c) => -3.8 + c * 0.85);
  const spools = columns.flatMap((z) => tiers.map((y): V3 => [0, y, z]));
  /** The guide board at the head of the rack, and its eye for the yarn from column `c`, tier `t`, side `s`. */
  const board = 3.65;
  const eye = (c: number, t: number, s: number): V3 => [
    s * (0.42 + c * 0.065),
    0.72 + t * 0.5,
    board + 0.035,
  ];
  /** Guide rods above the spools: height over the axle, and distance along the rack. */
  const [over, after] = [0.37, 0.43];
  return {
    beacon: [1.2, 3.5, 3.95],
    ports: {
      input: port([0.95, 1.9, 0.4], [-1, 0, 0]),
      process: [0, 1.4, board],
      output: port([0, 1.36, 4.02], [0, 0, 1]),
    },
    fixed: build((b) => {
      const frame = '#2a5f9c';
      for (const z of [-4.1, -2.05, 0, 2.05, 3.45]) {
        for (const x of [-0.95, 0.95]) {
          b.box('paint', frame, [0.1, 3.25, 0.1], [x, 1.62, z]);
          b.box('dark', '#39424d', [0.24, 0.03, 0.24], [x, 0.015, z]);
        }
        b.box('paint', frame, [1.9, 0.08, 0.08], [0, 3.22, z]);
      }
      for (const x of [-0.95, 0.95])
        for (const y of [0.25, 0.62, 1.4, 2.18, 2.9, 3.22])
          b.box('paint', frame, [0.06, 0.06, 7.65], [x, y, -0.33]);
      for (const x of [-1.05, 1.05]) b.box('metal', STEEL, [0.08, 2.9, 0.1], [x, 1.45, board]);
      for (const i of range(5)) b.box('metal', STEEL, [2.1, 0.05, 0.05], [0, 0.69 + i * 0.5 - 0.02, board]);
      // Each yarn leaves its spool at the top, goes over a rod and round its end, along the side of the rack to the
      // head, through its own eye in the board, and into the collector.
      columns.forEach((z, c) =>
        tiers.forEach((y, t) => {
          b.rod('metal', CHROME, 0.01, [-1.04, y + over, z + after], [1.04, y + over, z + after], 6);
          for (const s of [-1, 1]) {
            const side = s * (1.055 + c * 0.008);
            b.thread(YARNS[s > 0 ? 2 : 0]!, [
              [s * 0.58, y + 0.272, z],
              [s * 0.58, y + over + 0.014, z + after],
              [side, y + over + 0.01, z + after + 0.02],
              [side, y + over, 3.42],
              eye(c, t, s),
              [s * (0.04 + c * 0.018), 1.36, 4.02],
            ]);
            b.fine(() => {
              b.box('paint', frame, [0.025, over, 0.025], [s * 0.95, y + over / 2, z + after]);
              b.cyl('metal', '#eef2f5', 0.018, 0.014, eye(c, t, s), 'z', 8);
            });
          }
        }),
      );
      // the corner posts round which the yarns turn towards the board
      for (const s of [-1, 1]) b.cyl('metal', CHROME, 0.02, 3.35, [s * 1.03, 1.675, 3.4], 'y', 10);
      b.body(PAINT.white, [1.0, 1.2, 0.36], [0, 0.62, 3.98], 0.06);
      b.body(PAINT.teal, [1.04, 0.12, 0.4], [0, 1.2, 3.98], 0.03);
      b.panel(-1.15, 3.9, -0.2);
      b.hazard([1.0, 0.06, 0.02], [0, 0.3, 4.17]);
    }),
    moving: [
      moving(
        spools,
        // Spools give off yarn as the looms take it; fuller and emptier ones turn at different speeds.
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED * CRIMP, 0.27) },
        (b) => {
          b.cyl('metal', '#7f8b98', 0.025, 1.85, [0, 0, 0], 'x', 8);
          for (const [i, x] of [-0.58, 0, 0.58].entries())
            b.reel(YARNS[i]!, 0.27, 0.42, [x, 0, 0], 'x', '#5f6b79');
        },
        { jitter: 0.5 },
      ),
      moving(
        [
          [-0.22, 1.32, 4.02],
          [0.22, 1.32, 4.02],
        ],
        { kind: 'spin', axis: 'y', speed: 6 },
        (b) => {
          b.cyl('metal', CHROME, 0.1, 0.12, [0, 0, 0], 'y', 16);
          b.box('dark', IRON, [0.2, 0.125, 0.03], [0, 0, 0]);
        },
      ),
    ],
    flows: [],
  };
}

/** Winder: gathers woven tape onto three large reels through a dancer. */
export function tapeCollector(): MachineModel {
  const xs = [-1.2, 0, 1.2];
  return {
    beacon: [1.85, 2.75, -0.95],
    ports: {
      input: port([0, 1.5, -0.98], [0, 1, 0]),
      process: [0, 1.85, -0.14],
      output: port([0, 1.75, 0.5], [0, 0, 1]),
    },
    fixed: build((b) => {
      b.feet(3.6, 1.9);
      b.body(PAINT.white, [3.9, 0.62, 2.2], [0, 0.47, 0], 0.07);
      b.body(PAINT.teal, [3.94, 0.1, 2.24], [0, 0.8, 0], 0.03);
      b.fine(() => range(3).forEach((i) => b.louvre(0.6, 0.26, [-1.2 + i * 1.2, 0.45, 1.11])));
      for (const x of [-1.85, 1.85]) {
        b.box('paint', PAINT.slate, [0.16, 1.7, 0.2], [x, 1.65, -0.75]);
        b.box('paint', PAINT.slate, [0.14, 0.14, 1.4], [x, 1.42, 0.0]);
        b.box('paint', PAINT.slate, [0.14, 0.7, 0.16], [x, 1.15, 0.5]);
      }
      b.box('paint', PAINT.slate, [3.9, 0.16, 0.2], [0, 2.5, -0.75]);
      for (const x of xs)
        for (const dx of [-0.25, 0.25])
          b.ribbon(
            'tape',
            TAPE,
            [
              [x + dx, 0.85, -0.98],
              [x + dx, 2.1, -0.98],
              ...arcX(x + dx, 2.15, -0.88, 0.1, PI, PI * 0.15),
              [x + dx, 1.75, -0.2],
              ...arcX(x + dx, 1.7, -0.14, 0.085, PI * 1.05, PI * 1.85),
              [x + dx, 2.0, 0.2],
              ...arcX(x + dx, 1.5, 0.5, 0.505, PI * 0.72, PI * 0.3),
            ],
            0.42,
            'x',
          );
      b.pendant(1.85, 0.75, 2.0, 0.1, 0.4);
      b.motor(-1.75, 1.1, -0.2, 'x', 0.7);
    }),
    moving: [
      moving(
        [
          [0, 2.15, -0.88],
          [0, 1.7, -0.14],
        ],
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED, 0.08) },
        (b) => {
          b.cyl('metal', '#d6dde4', 0.08, 3.6, [0, 0, 0], 'x', 16);
          b.box('dark', IRON, [3.5, 0.02, 0.164], [0, 0, 0]);
        },
      ),
      moving(
        xs.map((x): V3 => [x, 1.5, 0.5]),
        // the tape winds on at its own speed; reels filled more or less turn a little slower or faster
        { kind: 'spin', axis: 'x', speed: rollerSpeed(TAPE_SPEED, 0.5) },
        (b) => {
          b.reel(TAPE, 0.5, 1.0, [0, 0, 0], 'x', FLANGE);
          b.cyl('metal', IRON, 0.06, 1.25, [0, 0, 0], 'x', 12);
        },
        { jitter: 0.12 },
      ),
    ],
    flows: [],
  };
}
