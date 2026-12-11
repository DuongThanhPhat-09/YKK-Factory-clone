import type { FloorDef } from '@twin/shared';
import { Builder, type Part, range } from '../kit';

/** Small equipment that makes a floor look used. One merged mesh per surface and floor. */

function drum(b: Builder, x: number, z: number, color: string): void {
  b.cyl('paint', color, 0.34, 0.98, [x, 0.5, z], 'y', 20);
  for (const y of [0.04, 0.34, 0.66, 0.97])
    b.ring('paint', color, 0.345, 0.018, [x, y, z], [Math.PI / 2, 0, 0]);
  b.cyl('dark', '#39424d', 0.05, 0.03, [x + 0.16, 1.0, z], 'y', 10);
}
