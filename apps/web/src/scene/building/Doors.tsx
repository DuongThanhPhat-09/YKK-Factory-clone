import { type ThreeEvent, useFrame } from '@react-three/fiber';
import {
  DOOR_SENSE_M,
  DOOR_WIDTH,
  type DoorDef,
  type DoorState,
  DOORS,
  FLOOR_Y,
  smoothStep,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useUi } from '../../store/ui';
import { playback } from '../flow/FlowGoods';
import { Builder, type Part, range } from '../kit';
import { castsShadow, MATERIALS } from '../materials/surfaces';
import { noRaycast, Parts } from '../Parts';
