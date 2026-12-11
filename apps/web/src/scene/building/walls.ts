import { type BuildingDef, FLOOR_Y, holesIn } from '@twin/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** How far below the floor of a storey its cladding starts. */
export const STOREY_BASE = 0.2;

/** A doorway cut into a wall, in the wall's own direction: middle, half width and height of the hole. */
export interface Notch {
  at: number;
  half: number;
  top: number;
}

/**
 * A flat wall `len` long and `h` high, in the XY plane, from y = 0 up, facing +z, with doorways cut up from its foot.
 * A real opening: the wall has no face across it. The texture repeats every `tile` metres along the wall and once up
 * it, the same on every wall whatever its length.
 */
export function wallGeometry(
  len: number,
  h: number,
  notches: readonly Notch[],
  tile: number,
): THREE.BufferGeometry {
  const half = len / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  for (const n of [...notches].sort((a, b) => a.at - b.at)) {
    const [x0, x1] = [Math.max(-half, n.at - n.half), Math.min(half, n.at + n.half)];
    if (x1 <= x0) continue;
    shape.lineTo(x0, 0);
    shape.lineTo(x0, Math.min(h, n.top));
    shape.lineTo(x1, Math.min(h, n.top));
    shape.lineTo(x1, 0);
  }
  shape.lineTo(half, 0);
  shape.lineTo(half, h);
  shape.lineTo(-half, h);
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes['position'] as THREE.BufferAttribute;
  const uv = g.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + half) / tile, pos.getY(i) / h);
  uv.needsUpdate = true;
  return g;
}

/** Where each of the four faces of a box `w` by `d` stands, and its turn about y, so that it faces out of the box. */
export const FACES_OUT = (w: number, d: number) =>
  ({
    south: { position: [0, 0, d / 2], turn: 0, len: w },
    north: { position: [0, 0, -d / 2], turn: Math.PI, len: w },
    east: { position: [w / 2, 0, 0], turn: Math.PI / 2, len: d },
    west: { position: [-w / 2, 0, 0], turn: -Math.PI / 2, len: d },
  }) as const;

/**
 * Along a face turned by `turn`, where a point of the scene lies, from the middle of the face: x of a south face runs
 * with the scene's x, of a north face against it, of an east face against z and of a west face with z.
 */
export function alongFace(side: keyof ReturnType<typeof FACES_OUT>, dx: number, dz: number): number {
  if (side === 'south') return dx;
  if (side === 'north') return -dx;
  if (side === 'east') return -dz;
  return dz;
}

/**
 * The cladding of one storey: four walls and the top, facing out. On the ground floor the walls have real openings
 * where the doors are, so that a vehicle drives through the wall, not into it.
 */
export function storeyFaces(
  b: BuildingDef,
  level: number,
): {
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotation: [number, number, number];
}[] {
  const h = b.floorHeight;
  const faces = FACES_OUT(b.width, b.depth);
  const walls = (Object.keys(faces) as (keyof typeof faces)[]).map((side) => {
    const f = faces[side];
    const notches = holesIn(b.id, level, side).map((hole) => ({
      at: alongFace(
        side,
        side === 'south' || side === 'north' ? hole.at - b.position[0] : 0,
        side === 'east' || side === 'west' ? hole.at - b.position[1] : 0,
      ),
      half: hole.half,
      // From the foot of the storey, which stands a little below the floor.
      top: hole.top + FLOOR_Y - STOREY_BASE,
    }));
    return {
      geometry: wallGeometry(f.len, h, notches, 8),
      position: [f.position[0], 0, f.position[2]] as [number, number, number],
      rotation: [0, f.turn, 0] as [number, number, number],
    };
  });
  const top = new THREE.PlaneGeometry(b.width, b.depth).rotateX(-Math.PI / 2);
  return [...walls, { geometry: top, position: [0, h, 0], rotation: [0, 0, 0] }];
}

/** The faces of a storey as one geometry, placed: one draw call for the whole cladding of a storey. */
export function storeyShell(b: BuildingDef, level: number): THREE.BufferGeometry {
  const faces = storeyFaces(b, level).map(({ geometry, position, rotation }) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    return g.applyMatrix4(new THREE.Matrix4().makeRotationY(rotation[1]).setPosition(...position));
  });
  const merged = mergeGeometries(faces, false)!;
  faces.forEach((g) => g.dispose());
  return merged;
}
