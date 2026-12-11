import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Surface } from './materials/surfaces';

export type { Surface };
export type V3 = [number, number, number];
export type Axis = 'x' | 'y' | 'z';
