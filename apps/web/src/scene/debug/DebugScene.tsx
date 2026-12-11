import { useFrame } from '@react-three/fiber';
import {
  buildingById,
  checkPoint,
  floorHeightOf,
  MACHINES,
  obstaclesOn,
  type Point3,
  PROFILES,
  VEHICLES,
} from '@twin/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { api } from '../../api';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { motions } from '../flow/FlowGoods';
import type { V3 } from '../kit';
import { machineModel, type ModelType, variantOf } from '../machines/index';
import { LAYERS, useDebug } from './store';

const material = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true });

/** Collects line segments in scene coordinates. */
class Lines {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly c = new THREE.Color();
}
