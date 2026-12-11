import { useFrame } from '@react-three/fiber';
import {
  buildingById,
  DOOR_WIDTH,
  DOORS,
  FLEET,
  floorHeightOf,
  LANE_Z,
  LIFT_HALF,
  type FlowLive,
  type LiftDef,
  LIFTS,
  OUTWARD,
  RAMP_LENGTH,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useUi } from '../../store/ui';
import { LANES } from '../effects/network';
import { motions, playback } from '../flow/FlowGoods';
import { onFloor } from '../flow/where';
import { Builder, type Part, range } from '../kit';
import { Parts } from '../Parts';

export const LANE_ROOF = 4.6;

/** Ramps and the covered lane between the buildings. Conceptual: no real site is laid out like this. */
export function yardParts(): Part[] {
  const b = new Builder();
}
