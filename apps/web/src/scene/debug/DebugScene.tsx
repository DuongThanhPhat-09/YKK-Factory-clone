import { useFrame } from '@react-three/fiber';
import {
  buildingById,
  checkPoint,
  clearanceFor,
  DOOR_HOLE_HALF,
  DOOR_HOLE_TOP,
  DOOR_JAMB,
  DOOR_LEAF_PLANE,
  DOOR_ROTATION,
  DOOR_SENSE_M,
  DOOR_WIDTH,
  DOORS,
  doorClearance,
  doorTravel,
  DOORWAY_R,
  FLOOR_Y,
  VEHICLE_TYPE_IDS,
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
import { openOf } from '../building/Doors';
import { motions, playback } from '../flow/FlowGoods';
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

  const geometry = useMemo(() => {
    const l = new Lines();
    if (floorId) {
      const b = buildingById.get(MACHINES.find((m) => m.floorId === floorId)!.buildingId)!;
      const y = floorHeightOf(floorId);
      for (const d of MACHINES.filter((m) => m.floorId === floorId)) {
        const p = placements[d.id] ?? d;
        const m = new THREE.Matrix4()
          .makeRotationY((-p.rotation * Math.PI) / 180)
          .setPosition(b.position[0] + p.x, y, b.position[1] + p.z);
        const at = (q: V3): V3 => new THREE.Vector3(...q).applyMatrix4(m).toArray();
        if (on.axes) {
          l.seg(at([0, 0, 0]), at([1.2, 0, 0]), '#ff6b6b');
          l.seg(at([0, 0, 0]), at([0, 1.2, 0]), '#69db7c');
          l.seg(at([0, 0, 0]), at([0, 0, 1.2]), '#4dabf7');
        }
        if (on.boxes) {
          const { footprint, height } = PROFILES[d.type];
          const [w, e] = [footprint[0] / 2, footprint[1] / 2];
          l.box([-w, 0, -e], [w, height, e], m, LAYERS.boxes.color);
        }
        if (d.type === 'asrs') continue;
        for (const part of machineModel(d.type as ModelType, variantOf(d), 1).moving)
          for (const pivot of part.at) {
            if (on.pivots) l.cross(at(pivot), 0.12, LAYERS.pivots.color);
            if (on.strokes && part.motion.kind === 'press') {
              const { axis, stroke } = part.motion;
              const k = { x: 0, y: 1, z: 2 }[axis] as 0 | 1 | 2;
              const limit: V3 = [...pivot];
              limit[k] += stroke;
              l.seg(at(pivot), at(limit), LAYERS.strokes.color);
              for (const [c, color] of [
                [pivot, '#ffffff'],
                [limit, LAYERS.strokes.color],
              ] as const) {
                const min = c.map((v, i) => (i === k ? v : v - 0.3)) as V3;
                const max = c.map((v, i) => (i === k ? v : v + 0.3)) as V3;
                l.box(min, max, m, color);
              }
            }
          }
      }
      if (on.elevation) {
        const color = LAYERS.elevation.color;
        const [w, e] = [b.width / 2, b.depth / 2];
        const [x0, z0] = b.position;
        for (let x = -w; x <= w; x += 2) l.seg([x0 + x, y, z0 - e], [x0 + x, y, z0 + e], color);
        for (let z = -e; z <= e; z += 2) l.seg([x0 - w, y, z0 + z], [x0 + w, y, z0 + z], color);
        const m = new THREE.Matrix4().makeTranslation(x0, y, z0);
        for (const { rect } of obstaclesOn(floorId, placements))
          l.box([rect.x0, 0.02, rect.z0], [rect.x1, 0.3, rect.z1], m, '#ff6b6b');
      }
    }
    for (const { path } of routes)
      path.forEach((p, i) => {
        if (on.waypoints) l.cross([p[0], p[1] + 0.05, p[2]], 0.12, LAYERS.waypoints.color);
        if (on.paths && i > 0) {
          const q = path[i - 1]!;
          l.seg([q[0], q[1] + 0.05, q[2]], [p[0], p[1] + 0.05, p[2]], LAYERS.paths.color);
        }
      });
    return l.geometry();
  }, [on, floorId, placements, routes]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={99} />;
}

/** Boxes round the vehicles as drawn: orange, or red where the ground check objects. */
function Vehicles() {
  const ref = useRef<THREE.LineSegments>(null);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const l = new Lines();
    const { live, placements } = useLive.getState();
    for (const v of live?.flow.vehicles ?? []) {
      const m = motions.get(v.id);
      if (!m) continue;
      const [len, width, height] = VEHICLES[v.type].size;
      const matrix = new THREE.Matrix4().makeRotationY(-m.heading).setPosition(m.x, m.y, m.z);
      const bad = v.status === 'BLOCKED' || checkPoint([m.x, m.y, m.z], placements) === 'off the floor';
      l.box(
        [-len / 2, 0, -width / 2],
        [len / 2, height, width / 2],
        matrix,
        bad ? '#ff4040' : LAYERS.vehicles.color,
      );
    }
    mesh.geometry.dispose();
    mesh.geometry = l.geometry();
  });
  return <lineSegments ref={ref} material={material} frustumCulled={false} renderOrder={99} />;
}

/**
 * Each door in its own frame: origin and axes, the bounds of the door, the hole in the wall, which way the panels
 * move, the opening they leave now (green if it clears every vehicle, amber otherwise) against the largest vehicle's
 * needs, the doorway the traffic coordinator reserves, and the zones where vehicles are sensed coming and going.
 */
function Doors() {
  const ref = useRef<THREE.LineSegments>(null);
  const widest = VEHICLE_TYPE_IDS.map(clearanceFor).reduce((a, b) => ({
    width: Math.max(a.width, b.width),
    height: Math.max(a.height, b.height),
  }));
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const l = new Lines();
    DOORS.forEach((d, i) => {
      const m = new THREE.Matrix4().makeRotationY(DOOR_ROTATION[d.side]).setPosition(d.x, FLOOR_Y, d.z);
      const at = (q: V3): V3 => new THREE.Vector3(...q).applyMatrix4(m).toArray();
      const H = d.height;
      l.seg(at([0, 0.02, 0]), at([1.2, 0.02, 0]), '#ff6b6b');
      l.seg(at([0, 0.02, 0]), at([0, 1.2, 0]), '#69db7c');
      l.seg(at([0, 0.02, 0]), at([0, 0.02, 1.2]), '#4dabf7');
      // the door, and the hole in the wall
      l.box([-0.7, 0, -DOOR_JAMB - 0.11], [0.3, H + 0.65, DOOR_JAMB + 0.11], m, '#adb5bd');
      l.box([-0.001, 0, -DOOR_HOLE_HALF], [0.001, DOOR_HOLE_TOP, DOOR_HOLE_HALF], m, '#f783ac');
      // which way the panels go
      const x = DOOR_LEAF_PLANE;
      if (d.kind === 'SLIDING')
        for (const s of [-1, 1]) l.seg(at([x, H / 2, s * 0.3]), at([x, H / 2, s * 1.3]), '#ffd43b');
      else l.seg(at([x, 0.6, 0]), at([x, 1.6, 0]), '#ffd43b');
      // the opening now, and what the widest and tallest vehicle needs
      const open = openOf(i, d.id);
      const c = doorClearance(d, open);
      const ok = c.width >= widest.width && c.height >= widest.height;
      l.box([x - 0.02, 0, -c.width / 2], [x + 0.02, c.height, c.width / 2], m, ok ? '#38d9a9' : '#ffa94d');
      l.box([-0.03, 0, -widest.width / 2], [0.03, widest.height, widest.width / 2], m, '#e599f7');
      // the doorway that is reserved, and the sensing zones each side
      l.box([-DOORWAY_R, 0, -DOOR_WIDTH / 2], [DOORWAY_R, 0.05, DOOR_WIDTH / 2], m, '#74c0fc');
      l.box([DOORWAY_R, 0, -DOOR_WIDTH / 2], [DOOR_SENSE_M, 0.03, DOOR_WIDTH / 2], m, LAYERS.doors.color);
      l.box([-DOOR_SENSE_M, 0, -DOOR_WIDTH / 2], [-DOORWAY_R, 0.03, DOOR_WIDTH / 2], m, LAYERS.doors.color);
      // progress, as a bar over the lintel
      const t = doorTravel(open);
      l.seg(
        at([0.3, H + 0.75, -1]),
        at([0.3, H + 0.75, -1 + 2 * t]),
        playback.doorState(i) === 'FAULT' ? '#ff4040' : '#ffffff',
      );
    });
    mesh.geometry.dispose();
    mesh.geometry = l.geometry();
  });
  return <lineSegments ref={ref} material={material} frustumCulled={false} renderOrder={99} />;
}

export default function DebugScene() {
  const vehicles = useDebug((s) => s.on.vehicles);
  const doors = useDebug((s) => s.on.doors);
  return (
    <>
      <Still />
      {vehicles && <Vehicles />}
      {doors && <Doors />}
    </>
  );
}
