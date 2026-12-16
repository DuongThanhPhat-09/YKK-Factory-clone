import type { FloorDef } from '@twin/shared';
import { Builder, type Part, range } from '../kit';

/** Small equipment that makes a floor look used. One merged mesh per surface and floor. */

function drum(b: Builder, x: number, z: number, color: string): void {
  b.cyl('paint', color, 0.34, 0.98, [x, 0.5, z], 'y', 20);
  for (const y of [0.04, 0.34, 0.66, 0.97])
    b.ring('paint', color, 0.345, 0.018, [x, y, z], [Math.PI / 2, 0, 0]);
  b.cyl('dark', '#39424d', 0.05, 0.03, [x + 0.16, 1.0, z], 'y', 10);
}
function tank(b: Builder, x: number, z: number, r: number, h: number): void {
  for (const a of [0.8, 2.4, 4, 5.5]) {
    const [px, pz] = [x + Math.cos(a) * r * 0.8, z + Math.sin(a) * r * 0.8];
    b.cyl('paint', '#59636f', 0.08, 0.8, [px, 0.4, pz], 'y', 8);
    b.box('dark', '#39424d', [0.24, 0.03, 0.24], [px, 0.015, pz]);
  }
  b.cyl('metal', '#c9d1d8', r, h, [x, 0.7 + h / 2, z], 'y', 30);
  b.dome('metal', '#c9d1d8', r, [x, 0.7 + h, z], undefined, 0.45);
  for (const k of [0.1, 0.5, 0.9])
    b.ring('metal', '#8e99a6', r + 0.005, 0.03, [x, 0.7 + h * k, z], [Math.PI / 2, 0, 0]);
  b.cyl('metal', '#9aa5b1', 0.24, 0.1, [x, 0.72 + h + r * 0.45, z], 'y', 18);
  b.pipe(
    '#2f74a8',
    0.07,
    [
      [x, 0.6, z + r],
      [x, 0.6, z + r + 0.6],
      [x, 0.1, z + r + 0.6],
    ],
    'paint',
  );
  b.valve([x, 0.6, z + r + 0.3], 'z', false, 0.07);
  b.gauge([x + 0.2, 1.3, z + r + 0.01], 0.12);
  b.fine(() => b.ladder([x - r * 0.5, 0.1, z + r * 0.9], 0.7 + h, 0.4));
}
function stairs(b: Builder, x0: number, z0: number, x1: number, z1: number): void {
  const n = 13;
  const len = x1 - x0 - 1;
  for (const i of range(n))
    b.box(
      'metal',
      '#8e99a6',
      [(len / n) * 1.05, 0.05, z1 - z0 - 2.4],
      [x0 + 0.6 + (len * i) / n, 0.2 + i * 0.28, (z0 + z1) / 2],
    );
  const slope = Math.atan2(n * 0.28, len);
  for (const z of [z0 + 1.15, z1 - 1.15]) {
    b.box('paint', '#59636f', [len / Math.cos(slope), 0.22, 0.06], [(x0 + x1) / 2, 2.0, z], [0, 0, slope]);
    b.box('paint', '#dba91b', [len / Math.cos(slope), 0.05, 0.05], [(x0 + x1) / 2, 3.0, z], [0, 0, slope]);
    for (const i of range(5))
      b.box(
        'paint',
        '#dba91b',
        [0.05, 1.0, 0.05],
        [x0 + 0.8 + (len * i) / 4.4, 0.65 + (i * n * 0.28) / 4.4, z],
      );
  }
}
function bench(b: Builder, x: number, z: number): void {
  b.body('#9a7c55', [2.2, 0.07, 0.9], [x, 0.9, z], 0.01, 'wood');
  for (const dx of [-1, 1])
    for (const dz of [-0.35, 0.35]) b.box('paint', '#5f6b79', [0.07, 0.88, 0.07], [x + dx, 0.44, z + dz]);
  b.body('#2a5f9c', [0.6, 0.5, 0.7], [x + 0.7, 0.6, z], 0.02);
  for (const k of range(3))
    b.box('metal', '#aeb9c4', [0.4, 0.03, 0.03], [x + 0.7, 0.46 + k * 0.15, z + 0.36]);
  b.box('paint', '#8f9ba8', [2.2, 0.9, 0.04], [x, 1.4, z - 0.43]);
  for (const k of range(5))
    b.box(
      'dark',
      ['#c8692a', '#2f6db0', '#39424d'][k % 3]!,
      [0.06, 0.3 + (k % 2) * 0.16, 0.03],
      [x - 0.85 + k * 0.2, 1.5, z - 0.39],
    );
  b.box('dark', '#1b2129', [0.56, 0.36, 0.04], [x + 0.5, 1.3, z - 0.2]);
  b.box('glow', '#134a5f', [0.5, 0.3, 0.01], [x + 0.5, 1.3, z - 0.175]);
  b.box('paint', '#2f6db0', [0.4, 0.2, 0.3], [x - 0.3, 1.04, z]);
  b.cyl('dark', '#39424d', 0.2, 0.06, [x - 0.2, 0.62, z + 0.85], 'y', 18);
  b.cyl('metal', '#8e99a6', 0.03, 0.6, [x - 0.2, 0.3, z + 0.85], 'y', 8);
  // Anti-fatigue mat where whoever works here stands, with bevelled yellow edges; within the bench's own floor space
  // (see FIXTURES in nav.ts), so it is in nobody's way.
  b.box('rubber', '#23272c', [2.0, 0.014, 0.6], [x, 0.007, z + 0.78]);
  for (const s of [-1, 1]) b.box('rubber', '#c9a634', [0.05, 0.012, 0.6], [x + s * 1.02, 0.006, z + 0.78]);
}

/** Cones and chain around equipment under service. */
function bollards(b: Builder, points: [number, number][]): void {
  for (const [x, z] of points) {
    b.cyl('paint', '#dba91b', 0.08, 1.0, [x, 0.5, z], 'y', 14);
    b.cyl('dark', '#20262e', 0.083, 0.14, [x, 0.75, z], 'y', 14);
    b.cyl('dark', '#39424d', 0.14, 0.03, [x, 0.015, z], 'y', 14);
  }
}
export function shelf(b: Builder, x: number, z: number): void {
  for (const dx of [-1.1, 1.1])
    for (const dz of [-0.28, 0.28]) b.box('paint', '#59636f', [0.06, 2.1, 0.06], [x + dx, 1.05, z + dz]);
  for (const i of range(4)) {
    b.box('galvanized', '#aeb9c4', [2.3, 0.04, 0.66], [x, 0.15 + i * 0.6, z]);
    if (i < 3)
      for (const k of range(4))
        b.body(
          ['#2f6db0', '#c8692a', '#3c7457', '#8f9ba8'][(i + k) % 4]!,
          [0.42, 0.26, 0.5],
          [x - 0.8 + k * 0.53, 0.31 + i * 0.6, z],
          0.03,
        );
  }
}
function wasteBins(b: Builder, x: number, z: number): void {
  for (const [i, c] of ['#2f6db0', '#3c7457', '#59636f'].entries()) {
    b.body(c, [0.55, 0.9, 0.6], [x + i * 0.65, 0.5, z], 0.05, 'plastic');
    b.body(c, [0.58, 0.08, 0.64], [x + i * 0.65, 0.98, z], 0.03, 'plastic');
    // wheels at the back
    for (const s of [-1, 1])
      b.cyl('rubber', '#1b1e22', 0.06, 0.05, [x + i * 0.65 + s * 0.22, 0.06, z - 0.26], 'x', 10);
  }
}

/** Fixed equipment only. Goods are drawn from the simulation, so none stand around as decoration. */
export function floorProps(floor: FloorDef, w: number, d: number): Part[] {
  const b = new Builder(true);
  const [hw, hd] = [w / 2, d / 2];
  switch (floor.id) {
    case 'F1-1':
      for (const i of range(5)) drum(b, -25.5 + i * 0.85, 9.5, i % 2 ? '#2b5f9c' : '#8d99a8');
      bench(b, 0, 9);
      bench(b, 4, 9);
      shelf(b, 7.6, 8.8);
      wasteBins(b, -18, 9.4);
      bollards(b, [
        [11.3, -10],
        [11.3, -4],
        [11.3, 2],
        [11.3, 8],
      ]);
      break;
    case 'F2-1':
      for (const x of [-20.5, -17, -13.5]) tank(b, x, 7.5, 1.2, 2.6);
      tank(b, -9.5, 7.5, 0.9, 2);
      // pipe bridge feeding the dyeing machines
      for (const z of [-12.6, -13])
        b.pipe(
          z < -12.8 ? '#2f74a8' : '#b8503f',
          0.1,
          [
            [-22, 5.2, z],
            [-4.5, 5.2, z],
          ],
          'paint',
        );
      for (const x of [-22, -13.7, -4.5]) {
        b.box('paint', '#59636f', [0.2, 5.4, 0.2], [x, 2.7, -12.8]);
        b.box('paint', '#59636f', [0.2, 0.16, 1.4], [x, 5.0, -12.8]);
      }
      for (const x of [-19, -10.5])
        for (const z of [-10.2, -4.4])
          b.pipe(
            '#2f74a8',
            0.07,
            [
              [x, 5.2, -13],
              [x, 5.2, z],
              [x, 3.4, z],
            ],
            'paint',
          );
      b.pipe('#b9c4ce', 0.12, [
        [-20.5, 4.4, 7.5],
        [-20.5, 5, 7.5],
        [-9.5, 5, 7.5],
        [-9.5, 3.6, 7.5],
      ]);
      wasteBins(b, 8.6, 3);
      bollards(b, [
        [11.2, -12],
        [11.2, -6],
        [11.2, 0],
        [11.2, 6],
      ]);
      stairs(b, -24, 13, -18, 19);
      break;
    case 'F2-2':
      for (const x of [0, 4, 8]) bench(b, x, 9);
      shelf(b, 12, 9.6);
      wasteBins(b, 15, 10.5);
      stairs(b, -24, 13, -18, 19);
      break;
    case 'F3-1':
      for (const i of range(4)) drum(b, -28 + i * 0.85, -4.6, '#a9793f');
      wasteBins(b, 2, 7.5);
      bollards(b, [
        [17.9, -12],
        [17.9, -6],
        [17.9, 0],
        [17.9, 6],
      ]);
      break;
    case 'F3-2':
      for (const x of [-14, -8]) bench(b, x, 6);
      tank(b, 2.5, -13.5, 0.9, 2.2);
      tank(b, 5.5, -13.5, 0.9, 2.2);
      bench(b, 14, 6);
      shelf(b, 19, 6.6);
      wasteBins(b, 8, 8);
      stairs(b, -30, 14.5, -23, 20);
      break;
  }
  // crash barriers where the aisle meets the walls
  for (const s of [-1, 1]) {
    b.box('paint', '#dba91b', [0.1, 0.18, 4], [s * (hw - 0.5), 0.4, hd - 3]);
    for (const z of [hd - 4.8, hd - 3, hd - 1.2])
      b.box('paint', '#59636f', [0.1, 0.5, 0.1], [s * (hw - 0.5), 0.25, z]);
  }
  return b.build();
}
