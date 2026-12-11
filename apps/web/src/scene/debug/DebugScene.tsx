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

  seg(a: V3, b: V3, color: string): void {
    this.pos.push(...a, ...b);
    this.c.set(color);
    for (let i = 0; i < 2; i++) this.col.push(this.c.r, this.c.g, this.c.b);
  }
  cross(p: V3, r: number, color: string): void {
    for (const k of [0, 1, 2] as const) {
      const a: V3 = [...p];
      const b: V3 = [...p];
      a[k] -= r;
      b[k] += r;
      this.seg(a, b, color);
    }
  }
}
