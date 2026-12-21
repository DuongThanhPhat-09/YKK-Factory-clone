import {
  type BuildingDef,
  DEPARTMENTS,
  DOOR_HOLE_HALF,
  DOOR_HOLE_TOP,
  DOOR_WIDTH,
  type DoorDef,
  DOORS,
  type FloorDef,
  SLIDE_LEAF,
  SLIDE_TRAVEL,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Builder, type Part, range } from '../kit';
import { useFloorFrame, useFloorQuality } from '../floors/context';
import { LOD } from '../floors/keeper';
import { withLod } from '../kit';
import { noRaycast, Parts } from '../Parts';
import { canvasTexture } from '../materials/textures';
import { lampGrid } from '../materials/surfaces';
import { wallGeometry } from './walls';
import { CEILING_FAN, Fans } from './Ambience';

export const WALL_H = 6.6;
const TRUSS_Y = 5.6;

const disposeParts = (parts: Part[]) => parts.forEach((p) => p.geometry.dispose());

/** A doorway in an inner wall: where along the wall, and the kind of door, whose leaves may need room beside it. */
interface Doorway {
  at: number;
  kind: DoorDef['kind'];
}

/** Where the walls have services in front of them. */
function wallBays(len: number, doorway: Doorway | null) {
  const door = doorway?.at ?? null;
  const reach = doorway?.kind === 'SLIDING' ? SLIDE_TRAVEL + SLIDE_LEAF + 0.2 : DOOR_WIDTH / 2 + 0.3;
  const clear = (x: number, half: number) => door === null || Math.abs(x - door) > reach + half;
  const bays = Math.max(3, Math.round(len / 8));
  const step = (len - 0.8) / bays;
  return { door, reach, clear, bays, step };
}
/** Middles of the fans on a wall, whose blades turn and so are drawn on their own. */
function wallFans(len: number, seed: number, doorway: Doorway | null): [number, number, number][] {
  const { clear, bays, step } = wallBays(len, doorway);
  return range(bays)
    .filter((i) => (i + seed) % 5 === 4)
    .map((i): [number, number, number] => [-len / 2 + 0.4 + (i + 0.5) * step, 2.1, 0.29])
    .filter(([x]) => clear(x, 1.7));
}

/**
 * One inner wall face, `len` metres along x and facing +z, with its services. `seed` varies the arrangement. Nothing is
 * fixed across a doorway, nor where the leaves of a sliding door run beside it.
 */
function wallParts(len: number, seed: number, solid: boolean, doorway: Doorway | null): Part[] {
  const b = new Builder();
  const h = len / 2;
  const { door, reach, clear, bays, step } = wallBays(len, doorway);
  /** Runs along the wall, except across the doorway. */
  const run = (color: string, y: number, z: number, hh: number, t: number) => {
    const spans: [number, number][] =
      door === null
        ? [[-h, h]]
        : [
            [-h, door - reach + 0.1],
            [door + reach - 0.1, h],
          ];
    for (const [x0, x1] of spans) b.box('paint', color, [x1 - x0, hh, t], [(x0 + x1) / 2, y, z]);
  };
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
  for (const i of range(bays)) {
    const x = -h + 0.4 + (i + 0.5) * step;
    if (solid && (door === null || Math.abs(x - door) > step * 0.33 + DOOR_HOLE_HALF + 0.2)) {
      // window: frame, panes and mullions
      const ww = step * 0.66;
      b.box('paint', '#4a535d', [ww + 0.2, 1.7, 0.1], [x, 4.15, 0.05]);
      for (const k of range(4))
        for (const j of range(2))
          b.box(
            'daylight',
            j ? '#c9dcea' : '#b4cbdc',
            [ww / 4 - 0.07, 0.74, 0.03],
            [x - ww / 2 + ((k + 0.5) * ww) / 4, 3.75 + j * 0.8, 0.1],
          );
    }
    const kind = (i + seed) % 5;
    if (!clear(x, 1.7)) continue;
    if (kind === 0) {
      b.cabinet(x - 0.6, 0.5, 1.0, 2.1, 0.45);
      b.cabinet(x + 0.45, 0.5, 1.0, 2.1, 0.45, '#b5bfc8');
      b.box('metal', '#9aa5b1', [0.3, TRUSS_Y - 2.2, 0.12], [x, (TRUSS_Y + 2.2) / 2, 0.22]);
    } else if (kind === 1) {
      // extinguisher, sign and hose cabinet
      b.box('paint', '#c22f2b', [0.75, 0.8, 0.28], [x - 1.2, 1.45, 0.24]);
      b.box('paint', '#f3f5f7', [0.5, 0.5, 0.01], [x - 1.2, 1.45, 0.385]);
      b.cyl('paint', '#c22f2b', 0.1, 0.5, [x + 0.2, 0.85, 0.3], 'y', 16);
      b.cyl('dark', '#20262e', 0.04, 0.12, [x + 0.2, 1.15, 0.3], 'y', 10);
      b.box('paint', '#c22f2b', [0.34, 0.34, 0.02], [x + 0.2, 1.75, 0.16]);
      b.box('paint', '#ffffff', [0.08, 0.2, 0.022], [x + 0.2, 1.75, 0.16]);
    } else if (kind === 2) {
      // emergency exit
      b.box('paint', '#3f4a55', [1.3, 2.35, 0.12], [x, 1.18, 0.12]);
      b.box('paint', '#3c7457', [1.1, 2.2, 0.06], [x, 1.1, 0.19]);
      b.box('metal', '#c3ccd5', [0.8, 0.06, 0.06], [x, 1.05, 0.25]);
      b.box('dark', '#0f2b1d', [0.8, 0.3, 0.08], [x, 2.62, 0.2]);
      b.box('glow', '#2fc27e', [0.7, 0.2, 0.01], [x, 2.62, 0.245]);
      b.box('paint', '#e9f6ee', [0.26, 0.05, 0.004], [x + 0.1, 2.62, 0.252]);
    } else if (kind === 3) {
      // notice board and first aid
      b.box('paint', '#e6eaee', [2.0, 1.0, 0.05], [x, 1.95, 0.16]);
      for (const k of range(4))
        b.box(
          'paint',
          ['#2f6db0', '#c8692a', '#3c7457', '#b9c3cd'][k]!,
          [0.36, 0.6, 0.01],
          [x - 0.7 + k * 0.46, 1.92, 0.19],
        );
      b.box('paint', '#2f8f4a', [0.4, 0.4, 0.1], [x + 1.4, 1.9, 0.2]);
      b.box('paint', '#ffffff', [0.22, 0.07, 0.11], [x + 1.4, 1.9, 0.2]);
      b.box('paint', '#ffffff', [0.07, 0.22, 0.11], [x + 1.4, 1.9, 0.2]);
    } else {
      // wall fan
      b.box('paint', '#4a535d', [1.2, 1.2, 0.2], [x, 2.1, 0.14]);
      b.cyl('dark', '#1b2129', 0.5, 0.06, [x, 2.1, 0.23], 'z', 26);
      for (const k of range(2)) b.ring('metal', '#aeb9c4', 0.25 + k * 0.25, 0.012, [x, 2.1, 0.33]);
    }
  }
  // services: ladder-type cable tray, air, water and sprinkler mains
  for (const z of [0.75, 1.25]) b.box('galvanized', '#9aa5b1', [len - 1, 0.1, 0.03], [0, TRUSS_Y - 0.2, z]);
  b.fine(() => {
    for (const i of range(Math.round(len / 0.8)))
      b.box('galvanized', '#9aa5b1', [0.04, 0.03, 0.5], [-h + 0.8 + i * 0.8, TRUSS_Y - 0.23, 1.0]);
    for (const [k, color] of ['#20262e', '#2f6db0', '#20262e', '#b87a2c'].entries())
      b.cyl('dark', color, 0.035, len - 1.2, [0, TRUSS_Y - 0.18, 0.84 + k * 0.1], 'x', 6);
  });
  b.cyl('paint', '#b5352f', 0.09, len - 1, [0, TRUSS_Y - 0.75, 0.85], 'x', 14);
  b.cyl('paint', '#2f74a8', 0.07, len - 1, [0, TRUSS_Y - 1.0, 0.82], 'x', 14);
  b.cyl('metal', '#b9c4ce', 0.06, len - 1, [0, TRUSS_Y - 1.2, 0.8], 'x', 12);
  for (const i of range(bays * 2))
    b.box('metal', '#7f8a96', [0.04, 1.2, 0.05], [-h + 1.4 + (i * step) / 2, TRUSS_Y - 0.65, 0.72]);
  return b.build();
}

/**
 * Where across a floor (x from its middle) the large fans hang: halfway between two trusses, and over the workshop. The
 * racks of a store reach higher than the blades, so none hangs where they would sweep through its zone.
 */
export function ceilingFans(w: number, floorId: string): number[] {
  const bays = Math.max(3, Math.round(w / 8));
  const step = (w - 0.8) / bays;
  const stores = DEPARTMENTS.filter((x) => x.floorId === floorId && x.id.startsWith('WH'));
  const free = range(bays)
    .map((i) => -w / 2 + 0.4 + (i + 0.5) * step)
    .filter((x) =>
      stores.every(({ zone }) => x + CEILING_FAN + 0.5 < zone.x0 || x - CEILING_FAN - 0.5 > zone.x1),
    );
  return [0.25, 0.75].map((k) => free[Math.floor(free.length * k)]!);
}

/** Roof structure and lights, seen when the camera is down among the machines. */
function overheadParts(
  w: number,
  d: number,
  floorId: string,
): { steel: Part[]; lamps: Part[]; fans: [number, number, number][] } {
  const s = new Builder();
  const bays = Math.max(3, Math.round(w / 8));
  const step = (w - 0.8) / bays;
  for (const i of range(bays + 1)) {
    const x = -w / 2 + 0.4 + i * step;
    truss(s, x, d, TRUSS_Y + 0.3, TRUSS_Y + 1.5);
  }
  for (const k of range(Math.round(d / 5) + 1))
    s.box('paint', '#59636d', [w, 0.14, 0.1], [0, TRUSS_Y + 1.6, -d / 2 + (k * d) / Math.round(d / 5)]);
  // duct
  s.cyl('galvanized', '#aab4bd', 0.45, w - 6, [0, TRUSS_Y + 0.9, -d / 2 + 6], 'x', 20);
  for (const i of range(bays))
    s.box('galvanized', '#8e99a6', [0.9, 0.14, 0.5], [-w / 2 + (i + 0.5) * step, TRUSS_Y + 0.42, -d / 2 + 6]);
  const l = new Builder();
  // Where the shaders put their pools of light at night (see materials/surfaces).
  const [x0, z0, dx, dz] = lampGrid([0, 0], w, d);
  for (const i of range(bays))
    for (const k of range(4)) {
      const x = x0 + (i + 0.5) * dx;
      const z = z0 + (k + 0.5) * dz;
      l.cyl('dark', '#39424d', 0.02, 1.2, [x, TRUSS_Y + 0.85, z], 'y', 6);
      l.cone('dark', '#59636f', 0.12, 0.38, 0.26, [x, TRUSS_Y + 0.15, z], 18);
      l.cyl('glow', '#fff4dd', 0.33, 0.03, [x, TRUSS_Y + 0.02, z], 'y', 18);
    }
  // Large slow fans between the trusses.
  const fans = [0.25, 0.75].map((k): [number, number, number] => [
    -w / 2 + 0.4 + (Math.floor(bays * k) + 0.5) * step,
    TRUSS_Y + 0.35,
    0,
  ]);
  for (const [x, y, z] of fans) {
    s.cyl('paint', '#59636f', 0.04, 1.25, [x, y + 0.65, z], 'y', 10);
    s.cyl('paint', '#e8ecef', 0.16, 0.2, [x, y + 0.12, z], 'y', 18);
  }
  return { steel: s.build(), lamps: l.build(), fans };
}

/** Truss spanning z at `x`, between two heights. */
export function truss(b: Builder, x: number, d: number, y0: number, y1: number, color = '#646f7a'): void {
  for (const y of [y0, y1]) b.box('paint', color, [0.16, 0.12, d], [x, y, 0]);
  const n = Math.round(d / 2.4);
  for (const i of range(n)) {
    const z0 = -d / 2 + (i * d) / n;
    const z1 = z0 + d / n;
    b.rod('paint', color, 0.05, [x, i % 2 ? y1 : y0, z0], [x, i % 2 ? y0 : y1, z1], 6);
  }
}

let wallTexture: THREE.CanvasTexture | null = null;
/** Insulated wall panel with fine ribs. */
function panelTexture(): THREE.CanvasTexture {
  wallTexture ??= canvasTexture(
    256,
    64,
    (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 256, 64);
      for (let x = 0; x < 256; x += 16) {
        c.fillStyle = 'rgba(0,0,0,.05)';
        c.fillRect(x, 0, 5, 64);
        c.fillStyle = 'rgba(0,0,0,.09)';
        c.fillRect(x, 0, 1, 64);
      }
      c.fillStyle = 'rgba(0,0,0,.28)';
      c.fillRect(0, 0, 2, 64);
    },
    [1, 1],
  );
  return wallTexture;
}

/** Where a doorway is along an inner wall, in that wall's own direction, and its kind of door. */
function doorAt(b: BuildingDef, floor: FloorDef, side: DoorDef['side']): Doorway | null {
  const d = floor.level === 1 ? DOORS.find((x) => x.buildingId === b.id && x.side === side) : undefined;
  if (!d) return null;
  const at = side === 'south' ? b.position[0] - d.x : (d.z - b.position[1]) * (side === 'west' ? -1 : 1);
  return { at, kind: d.kind };
}

const eye = new THREE.Vector3();

/** Inner shell of an open floor. Anything between the camera and the machines is hidden. */
export function Shell({ b, floor }: { b: BuildingDef; floor: FloorDef }) {
  const { width: w, depth: d } = b;
  const lod = LOD[useFloorQuality()];
  const root = useRef<THREE.Group>(null);
  const sides = useRef<(THREE.Group | null)[]>([]);
  const overhead = useRef<THREE.Group>(null);

  const res = useMemo(
    () =>
      withLod(lod, () => {
        const doors = [null, doorAt(b, floor, 'west'), doorAt(b, floor, 'east'), doorAt(b, floor, 'south')];
        const lengths = [w, d, d, w];
        return {
          walls: doors.map((door, i) => wallParts(lengths[i]!, floor.level + [1, 3, 2, 0][i]!, true, door)),
          // The panels themselves, facing in, with real openings for the doors.
          faces: doors.map((door, i) =>
            wallGeometry(
              lengths[i]!,
              WALL_H,
              door ? [{ at: door.at, half: DOOR_HOLE_HALF, top: DOOR_HOLE_TOP }] : [],
              4,
            ),
          ),
          fans: doors.map((door, i) => wallFans(lengths[i]!, floor.level + [1, 3, 2, 0][i]!, door)),
          over: overheadParts(w, d),
        };
      }),
    [b, w, d, floor, lod],
  );
  useEffect(
    () => () => {
      res.walls.forEach(disposeParts);
      res.faces.forEach((g) => g.dispose());
      disposeParts(res.over.steel);
      disposeParts(res.over.lamps);
    },
    [res],
  );
  const mats = useMemo(() => {
    const map = panelTexture().clone();
    // The faces repeat it every 4 m along themselves.
    map.repeat.set(1, 1);
    map.needsUpdate = true;
    // The faces look into the building: whichever wall stands between the camera and the machines is seen from behind,
    // and so not drawn.
    const wall = new THREE.MeshStandardMaterial({ color: '#aeb6bc', map, roughness: 0.62, metalness: 0.1 });
    return { map, wall };
  }, []);
  useEffect(
    () => () => {
      mats.map.dispose();
      mats.wall.dispose();
    },
    [mats],
  );

  useFloorFrame(({ camera }) => {
    if (!root.current) return;
    root.current.worldToLocal(eye.copy(camera.position));
    const inside = [eye.z > -d / 2, eye.x > -w / 2, eye.x < w / 2, eye.z < d / 2];
    sides.current.forEach((g, i) => {
      if (g) g.visible = inside[i]!;
    });
    if (overhead.current) overhead.current.visible = eye.y < TRUSS_Y - 0.4;
  });

  const placing: [number, number, number, number][] = [
    [0, 0, -d / 2, 0],
    [-w / 2, 0, 0, Math.PI / 2],
    [w / 2, 0, 0, -Math.PI / 2],
    [0, 0, d / 2, Math.PI],
  ];
  return (
    <group ref={root}>
      {placing.map(([x, y, z, a], i) => (
        <mesh
          key={`face${i}`}
          geometry={res.faces[i]}
          material={mats.wall}
          position={[x, y, z]}
          rotation={[0, a, 0]}
          receiveShadow
          raycast={noRaycast}
        />
      ))}
      {placing.map(([x, y, z, a], i) => (
        <group
          key={i}
          ref={(g) => {
            sides.current[i] = g;
          }}
          position={[x, y, z]}
          rotation={[0, a, 0]}
        >
          <Parts parts={res.walls[i]!} shadows={false} />
          <Fans at={res.fans[i]!} />
        </group>
      ))}
      <group ref={overhead} visible={false}>
        <Parts parts={res.over.steel} shadows={false} />
        <Parts parts={res.over.lamps} shadows={false} />
        <Fans at={res.over.fans} flat />
      </group>
    </group>
  );
}
