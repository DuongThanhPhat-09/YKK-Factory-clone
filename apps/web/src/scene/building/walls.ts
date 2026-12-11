import { type BuildingDef, FLOOR_Y, holesIn } from '@twin/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** How far below the floor of a storey its cladding starts. */
export const STOREY_BASE = 0.2;

/** A doorway cut into a wall, in the wall's own direction: middle, half width and height of the hole. */
export interface Notch {
  at: number;
  half: number;