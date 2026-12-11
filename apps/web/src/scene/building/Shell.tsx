import { useFrame } from '@react-three/fiber';
import { type BuildingDef, DOOR_WIDTH, type DoorDef, DOORS, type FloorDef } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useUi } from '../../store/ui';
import { Builder, type Part, range } from '../kit';
import { LOD } from '../machines/FloorMachines';
import { withLod } from '../kit';
import { noRaycast, Parts } from '../Parts';
import { canvasTexture } from '../materials/textures';

export const WALL_H = 6.6;
const TRUSS_Y = 5.6;

const disposeParts = (parts: Part[]) => parts.forEach((p) => p.geometry.dispose());

/** One inner wall face, `len` metres along x and facing +z, with its services. `seed` varies the arrangement. */
function wallParts(len: number, seed: number, solid: boolean, door: number | null): Part[] {
  const b = new Builder();
  const h = len / 2;
  const clear = (x: number, half: number) =>
    door === null || Math.abs(x - door) > DOOR_WIDTH / 2 + 0.3 + half;
  /** Runs along the wall, except across the doorway. */
  const run = (color: string, y: number, z: number, hh: number, t: number) => {
    const spans: [number, number][] =
      door === null
        ? [[-h, h]]
        : [
            [-h, door - DOOR_WIDTH / 2 - 0.2],
            [door + DOOR_WIDTH / 2 + 0.2, h],
          ];
    for (const [x0, x1] of spans) b.box('paint', color, [x1 - x0, hh, t], [(x0 + x1) / 2, y, z]);
  };
  const bays = Math.max(3, Math.round(len / 8));
  const step = (len - 0.8) / bays;
  // kick wall with a capping rail and a crash barrier
  run('#8d969d', 0.575, 0.07, 1.15, 0.14);
  run('#a5adb3', 1.18, 0.1, 0.06, 0.2);
  run('#5d666e', 0.07, 0.09, 0.14, 0.16);
  // eaves beam
  b.box('paint', '#59636d', [len, 0.34, 0.06], [0, WALL_H - 0.2, 0.3]);
  for (const y of [WALL_H - 0.36, WALL_H - 0.04]) b.box('paint', '#59636d', [len, 0.04, 0.3], [0, y, 0.2]);

  for (const i of range(bays + 1)) {
    const x = -h + 0.4 + i * step;
    if (!clear(x, 0.3)) continue;
    // rolled steel column: two flanges and a web, on a base plate
    for (const z of [0.16, 0.6]) b.box('paint', '#6b7681', [0.36, WALL_H, 0.04], [x, WALL_H / 2, z]);
    b.box('paint', '#616c77', [0.04, WALL_H, 0.42], [x, WALL_H / 2, 0.38]);
    b.box('dark', '#4b545d', [0.6, 0.04, 0.8], [x, 0.02, 0.4]);
    b.box('paint', '#d9ab28', [0.42, 1.0, 0.1], [x, 0.5, 0.66]);
    b.fine(() => {
      for (const k of range(3)) b.box('dark', '#1c2026', [0.43, 0.12, 0.102], [x, 0.22 + k * 0.3, 0.661]);
      b.rod('paint', '#616c77', 0.06, [x, WALL_H - 1.3, 0.6], [x, WALL_H - 0.1, 1.7]);
    });
  }
}
