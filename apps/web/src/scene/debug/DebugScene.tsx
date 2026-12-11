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
  /** Box from `min` to `max` in the space of `m`. */
  box(min: V3, max: V3, m: THREE.Matrix4, color: string): void {
    const v = (i: number): V3 =>
      new THREE.Vector3(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2])
        .applyMatrix4(m)
        .toArray();
    for (let i = 0; i < 8; i++)
      for (const bit of [1, 2, 4]) if (!(i & bit)) this.seg(v(i), v(i | bit), color);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

function useRoutes(active: boolean): { id: string; path: Point3[] }[] {
  const [routes, setRoutes] = useState<{ id: string; path: Point3[] }[]>([]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () =>
      api<{ routes: { id: string; path: Point3[] }[] }>('/vehicles')
        .then((r) => live && setRoutes(r.routes))
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), 1000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active]);
  return active ? routes : [];
}

/** Everything that stands still between two changes of the layout. */
function Still() {
  const on = useDebug((s) => s.on);
  const floorId = useUi((s) => (s.entered ? s.floorId : null));
  const placements = useLive((s) => s.placements);
  const routes = useRoutes(on.paths || on.waypoints);
}
