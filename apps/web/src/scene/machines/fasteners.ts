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
