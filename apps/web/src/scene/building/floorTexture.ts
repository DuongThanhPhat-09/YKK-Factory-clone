import {
  departmentsOnFloor,
  type FloorDef,
  MACHINES,
  type MachinePlacement,
  PROFILES,
  RESTRICTED_AREAS,
} from '@twin/shared';
import type * as THREE from 'three';
import { canvasTexture, seeded, speckle } from '../materials/textures';

/** Main aisle of each floor, kept free of machines by the layout rules. */
export const AISLE: Record<string, { z: number; x0: number; x1: number }> = {
  'F1-1': { z: 16.4, x0: -25, x1: 2 },
  'F2-1': { z: 14.6, x0: -15, x1: 10 },
  'F2-2': { z: 14.6, x0: -15, x1: 21 },
  'F3-1': { z: 11, x0: -27, x1: 16 },
  'F3-2': { z: 12, x0: -20, x1: 27 },
};

const FONT = '"Inter Variable", Arial, sans-serif';

/** Painted epoxy floor: zones, walkways, hatching, machine pads and stencilled names in a single texture. */
export function floorTexture(
  floor: FloorDef,
  w: number,
  d: number,
  placements: Record<string, MachinePlacement>,
  maxWidth: number,
): THREE.CanvasTexture {
  const S = maxWidth / w;
}
