import * as THREE from 'three';
import { arcZ, type Builder, range, type V3, type Surface } from '../kit';
import {
  build,
  CHROME,
  DARK,
  flow,
  IRON,
  type MachineModel,
  moving,
  type MovingPart,
  PAINT,
  PI,
  press,
  STEEL,
  stepped,
} from './types';

/* Conceptual equipment for the three fastener chains. See the note in weaving.ts. */

const BRASS = '#cf9a4c';
/** What each product line looks like while it is being made. */
const LINE = {
  coil: { accent: PAINT.cream, trim: '#b07a12', tape: '#8a4168', surface: 'chain' as Surface },
  metal: { accent: '#6b7683', trim: PAINT.orange, tape: '#2d3f5c', surface: 'chainMetal' as Surface },
  vislon: { accent: PAINT.white, trim: '#2f8f4a', tape: '#2c6e57', surface: 'chain' as Surface },
};
export type Line = keyof typeof LINE;
