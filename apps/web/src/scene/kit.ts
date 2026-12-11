import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Surface } from './materials/surfaces';

export type { Surface };
export type V3 = [number, number, number];
export type Axis = 'x' | 'y' | 'z';
/** 0 simplified, 1 standard, 2 detailed. */
export type Lod = 0 | 1 | 2;

export interface Part {
  surface: Surface;
  geometry: THREE.BufferGeometry;
}
