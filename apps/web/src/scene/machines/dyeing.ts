import { arcZ, range, type V3 } from '../kit';
import { build, DARK, IRON, type MachineModel, moving, PAINT, PI, STEEL } from './types';

/*
 * Conceptual vessels and dryers. They show that dyeing happens in a closed vessel with circulation and drying;
 * no recipe, chemical or process parameter is represented.
 */
const SHELL = '#c9d1d8';

export function dyeing(): MachineModel {
  const y = 1.95;
  const z = -0.3;
  return {
    beacon: [2.4, 2.9, 1.55],
    progress: { pos: [1.72, 1.33, 1.27], height: 1.1 },
    fixed: build((b) => {
      b.box('dark', '#59636f', [5.0, 0.1, 3.9], [0, 0.05, 0]);
      for (const x of [-1.35, 0.95]) {
        b.box('paint', PAINT.slate, [0.22, 0.95, 1.9], [x, 0.58, z]);
        b.box('paint', PAINT.slate, [0.5, 0.06, 2.1], [x, 0.13, z]);
      }
      // ---- vessel: shell, dished ends, stiffening bands, insulation seams
      b.cyl('metal', SHELL, 1.12, 3.0, [-0.2, y, z], 'x', 44);
      b.dome('metal', SHELL, 1.12, [-1.7, y, z], [0, 0, PI / 2], 0.5);
      for (const x of [-1.55, -0.75, 0.05, 0.85])
        b.ring('metal', '#8e99a6', 1.125, 0.035, [x, y, z], [0, PI / 2, 0]);
      b.fine(() => {
        for (const a of [0.15, 0.85])
          b.box(
            'dark',
            '#8a95a1',
            [2.9, 0.012, 0.012],
            [-0.2, y + Math.sin(a * PI) * 1.122, z + Math.cos(a * PI) * 1.122],
          );
        b.plate([-0.35, y + 0.05, z + 1.125], 0.5);
      });
      // ---- quick-opening door with clamps, hinge and sight glass
      b.ring('paint', PAINT.blue, 1.02, 0.15, [1.36, y, z], [0, PI / 2, 0]);
      b.cyl('metal', '#aab4bf', 1.0, 0.06, [1.3, y, z], 'x', 40);
      b.cyl('dark', '#1c232c', 0.72, 0.03, [1.33, y, z], 'x', 32);
      b.ring('metal', '#d6dde4', 0.74, 0.07, [1.5, y, z], [0, PI / 2, 0]);
      b.cyl('glass', '#bfe6f5', 0.72, 0.03, [1.52, y, z], 'x', 32);
      for (const i of range(10)) {
        const a = (i * PI) / 5;
        b.body(
          IRON,
          [0.2, 0.12, 0.16],
          [1.48, y + Math.sin(a) * 1.05, z + Math.cos(a) * 1.05],
          0.03,
          'metal',
          [-a, 0, 0],
        );
      }
      b.box('paint', PAINT.blue, [0.18, 1.4, 0.16], [1.5, y, z - 1.2]);
      // ---- manway, safety valve and vent on top
      b.cyl('metal', SHELL, 0.32, 0.3, [-0.9, y + 1.2, z], 'y', 26);
      b.cyl('metal', '#9aa5b1', 0.42, 0.07, [-0.9, y + 1.36, z], 'y', 26);
      b.bolts([-0.9, y + 1.41, z], 0.36, 10, 'y', 0.03);
      b.pipe('#b9c4ce', 0.07, [
        [0.2, y + 1.05, z],
        [0.2, y + 1.6, z],
        [0.2, y + 1.6, -1.75],
        [0.2, 0.15, -1.75],
      ]);
      b.valve([0.2, y + 1.25, z], 'y', false, 0.07);
      b.gauge([-0.25, y + 0.78, z + 0.9], 0.13);
      b.gauge([0.2, y + 0.78, z + 0.9], 0.13);

      // ---- circulation loop: heat exchanger, pump and colour-coded pipework
      b.cyl('metal', SHELL, 0.28, 2.0, [-0.35, 0.5, 1.15], 'x', 26);
      for (const x of [-1.35, 0.65]) b.flange([x, 0.5, 1.15], 0.21, 'x');
      b.bolts([0.7, 0.5, 1.15], 0.28, 8, 'x', 0.025);
      b.pump(-0.1, 0.5, -1.65, 0.8);
      b.pipe(
        '#2f74a8',
        0.09,
        [
          [0.3, 0.5, -1.65],
          [1.5, 0.5, -1.65],
          [1.5, 0.5, 1.15],
          [0.7, 0.5, 1.15],
        ],
        'paint',
      );
      b.pipe(
        '#b8503f',
        0.09,
        [
          [-1.35, 0.5, 1.15],
          [-1.75, 0.5, 1.15],
          [-1.75, 1.6, 1.0],
          [-1.5, 1.6, 0.6],
        ],
        'paint',
      );
      b.pipe(
        '#2f74a8',
        0.09,
        [
          [-0.2, 0.95, z],
          [-0.2, 0.4, z],
          [-0.2, 0.4, -1.4],
        ],
        'paint',
      );
      b.valve([1.5, 0.5, -0.6], 'z', true, 0.09);
      b.valve([-1.75, 1.0, 1.09], 'y', false, 0.09);
      b.pipe('#b9c4ce', 0.08, [
        [-1.3, y + 0.85, z - 0.7],
        [-1.3, 3.6, z - 0.7],
        [-2.4, 3.6, z - 0.7],
        [-2.4, 0.15, z - 0.7],
      ]);
      b.flange([-1.3, 3.2, z - 0.7], 0.08, 'y');

      // ---- side tanks with agitators
      for (const [x, zz, r, h] of SIDE_TANKS) {
        for (const a of [0.5, 2.6, 4.7]) {
          const [px, pz] = [x + Math.cos(a) * r * 0.8, zz + Math.sin(a) * r * 0.8];
          b.rod('metal', '#8e99a6', 0.03, [px, 0.1, pz], [px, 0.55, pz]);
        }
        b.cone('metal', SHELL, r, 0.1, 0.28, [x, 0.5, zz], 26);
        b.cyl('metal', SHELL, r, h, [x, 0.64 + h / 2, zz], 'y', 28);
        b.ring('metal', '#9aa5b1', r, 0.025, [x, 0.64 + h, zz], [PI / 2, 0, 0]);
        b.motor(x, 0.64 + h + 0.4, zz, 'y', 0.7);
        b.box('paint', PAINT.slate, [r * 2, 0.05, 0.12], [x, 0.64 + h + 0.06, zz]);
      }
      // ---- operator platform
      b.screen('#8f9aa6', 2.0, 0.5, [0.1, 0.97, 1.78], 'y');
      for (const zz of [1.53, 2.03]) b.box('paint', PAINT.slate, [2.0, 0.08, 0.06], [0.1, 0.92, zz]);
      for (const x of [-0.88, 1.08]) b.box('paint', PAINT.slate, [0.07, 0.92, 0.07], [x, 0.46, 2.0]);
      b.railing([-0.88, 0.97, 2.0], [1.08, 0.97, 2.0], 0.95);
      b.ladder([-0.64, 0.05, 2.06], 0.97, 0.42);

      b.cabinet(2.35, 1.45, 0.6, 1.95, 0.6);
      b.screenUnit([2.35, 1.5, 1.72], 0);
      // housing of the progress column
      b.box('dark', '#39424d', [0.24, 1.36, 0.16], [1.72, 1.88, 1.2]);
      b.box('metal', IRON, [0.08, 1.2, 0.08], [1.72, 0.6, 1.2]);
      b.box('dark', '#10161e', [0.18, 1.2, 0.02], [1.72, 1.88, 1.285]);
    }),
    moving: [
      // carrier seen through the sight glass
      moving([1.32, y, z], { kind: 'spin', axis: 'x', speed: 1.3 }, (b) => {
        b.cyl('dark', '#39424d', 0.66, 0.04, [0.05, 0, 0], 'x', 28);
        for (const i of range(6)) {
          const a = (i * PI) / 3;
          b.cyl(
            'fabric',
            i % 2 ? '#a83f70' : '#c65d8c',
            0.18,
            0.1,
            [0.11, Math.sin(a) * 0.42, Math.cos(a) * 0.42],
            'x',
            16,
          );
        }
        b.cyl('metal', '#9aa5b1', 0.12, 0.14, [0.1, 0, 0], 'x', 14);
      }),
      // pump coupling, then agitator shafts
      moving([-0.12, 0.5, -1.65], { kind: 'spin', axis: 'x', speed: 13 }, (b) =>
        b.box('paint', PAINT.yellow, [0.1, 0.2, 0.06], [0, 0, 0]),
      ),
      moving(
        SIDE_TANKS.map(([x, zz, , h]): V3 => [x, 0.64 + h + 0.12, zz]),
        { kind: 'spin', axis: 'y', speed: 4 },
        (b) => {
          b.cyl('metal', '#e1e7ed', 0.03, 0.3, [0, 0, 0], 'y', 8);
          b.box('paint', PAINT.yellow, [0.2, 0.06, 0.06], [0, 0.02, 0]);
        },
      ),
    ],
    flows: [],
  };
}
/** x, z, radius, height. */
const SIDE_TANKS = [
  [-2.2, 1.5, 0.36, 1.0],
  [-2.1, -1.55, 0.34, 0.9],
] as const;

/** Drying tunnel: tape passes through heated chambers on rollers. */
export function dryer(): MachineModel {
  const lanes = [-0.54, -0.18, 0.18, 0.54];
  const chambers = range(4).map((i) => -1.95 + i * 1.3);
}
