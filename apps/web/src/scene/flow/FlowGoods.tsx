import { type ThreeEvent, useFrame } from '@react-three/fiber';
import {
  cargoSpot,
  type FlowLive,
  machineById,
  MACHINES,
  type PlacementMap,
  type ProductId,
  stackSpot,
  VEHICLE_TYPE_IDS,
  VEHICLES,
  type VehicleType,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { simRunning, useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { floorY } from '../camera/views';
import type { Part, Surface } from '../kit';
import { inOneDraw } from '../materials/solid';
import { castsShadow, MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { useRelease } from '../useRelease';
import { type GoodsKind, goodsModel, tintOf } from './goods';
import { type Load, Playback, type Shown } from './playback';
import { onBoard, vehicleModel } from './vehicles';
import {
  categoryColor,
  handlingSpot,
  inTheOpen,
  matches,
  NO_FILTER,
  onFloor,
  onStand,
  STACK,
  STAND_CAPACITY,
  type Standing,
  standing,
  standsOf,
  type Stands,
  truckedIn,
  truckPallets,
} from './where';

const MARKS = 512;
/** In a view of the whole complex, batches are marked by symbols of this size. The goods themselves keep theirs. */
const FAR_SCALE = 2.4;

const obj = new THREE.Object3D();
const child = new THREE.Matrix4();
const local = new THREE.Matrix4();
const vehicleMatrix = new THREE.Matrix4();
const point = new THREE.Vector3();
const tint = new THREE.Color();

/** Where each batch was last drawn, in scene coordinates. Rebuilt all the time; for markers and the camera. */
export const drawnAt = new Map<string, THREE.Vector3>();
/** What is on screen. The lifts and the debug view share it. */
export const playback = new Playback();
export const motions = playback.vehicles;

/**
 * Goods and vehicles are small, so on these the dark and painted surfaces look alike: one mesh draws both. Bare metal
 * stays apart on goods, where it is what they are made of.
 */
const simple = new WeakMap<readonly Part[], Part[]>();
function simplified(parts: readonly Part[], surfaces: readonly Surface[]): Part[] {
  const known = simple.get(parts);
  if (known) return known;
  const same = parts.filter((p) => surfaces.includes(p.surface));
  let out = [...parts];
  if (same.length > 1) {
    const geometry = mergeGeometries(
      same.map((p) => p.geometry),
      false,
    );
    out = [...parts.filter((p) => !same.includes(p)), { surface: 'paint', geometry }];
  }
  simple.set(parts, out);
  return out;
}
const SMALL: readonly Surface[] = ['paint', 'dark'];

/** Instances of one model. Instances are placed, never scaled. */
class Pool {
  readonly meshes: THREE.InstancedMesh[];
  private n = 0;
  private fixed = 0;
  private dirty = true;

  constructor(
    parts: readonly Part[],
    private readonly capacity: number,
    tinted: boolean,
    shadow = true,
  ) {
    this.meshes = parts.map((p) => {
      const mesh = new THREE.InstancedMesh(p.geometry, MATERIALS[p.surface], capacity);
      mesh.castShadow = shadow && castsShadow(p.surface);
      mesh.receiveShadow = p.surface !== 'glow';
      mesh.frustumCulled = false;
      mesh.raycast = noRaycast;
      mesh.userData['tinted'] = tinted && p.surface === 'fabric';
      mesh.count = 0;
      return mesh;
    });
  }
  put(matrix: THREE.Matrix4, color: THREE.Color | null): void {
    if (this.n >= this.capacity) return;
    for (const m of this.meshes) {
      m.setMatrixAt(this.n, matrix);
      if (color && m.userData['tinted']) m.setColorAt(this.n, color);
    }
    this.n++;
    this.dirty = true;
  }
  clear(): void {
    this.n = this.fixed = 0;
    this.dirty = true;
  }
  markFixed(): void {
    this.fixed = this.n;
  }
  rewind(): void {
    if (this.n !== this.fixed) this.dirty = true;
    this.n = this.fixed;
  }
  finish(): void {
    if (!this.dirty) return;
    this.dirty = false;
    for (const m of this.meshes) {
      m.count = this.n;
      m.visible = this.n > 0;
      for (const a of [m.instanceMatrix, m.instanceColor]) {
        if (!m.visible || !a) continue;
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }
  dispose(): void {
    // Geometry and materials are shared, so only the instance buffers go.
    for (const m of this.meshes) m.dispose();
  }
}

class GoodsField {
  readonly group = new THREE.Group();
  private goods = new Map<GoodsKind, Pool>();
  private bodies = new Map<VehicleType, Pool>();
  private wheels = new Map<VehicleType, Pool>();
  private marks: THREE.InstancedMesh;
  readonly picks: THREE.InstancedMesh;
  readonly ids: string[] = [];
  private n = 0;
  private fixed = 0;
  private fixedIds: string[] = [];

  constructor() {
    this.marks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      MARKS,
    );
    this.marks.raycast = noRaycast;
    this.marks.frustumCulled = false;
    // Never drawn: it only catches the pointer, at a fraction of the cost of testing the models.
    this.picks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ visible: false }),
      MARKS,
    );
    this.picks.frustumCulled = false;
    this.picks.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
    this.group.add(this.marks, this.picks);
    for (const type of VEHICLE_TYPE_IDS) {
      const m = vehicleModel(type);
      this.bodies.set(type, new Pool(inOneDraw(m.body), 64, false));
      this.wheels.set(type, new Pool(inOneDraw(m.wheel), 256, false, false));
    }
    for (const p of [...this.bodies.values(), ...this.wheels.values()]) this.group.add(...p.meshes);
  }

  private pools(): Pool[] {
    return [...this.goods.values(), ...this.bodies.values(), ...this.wheels.values()];
  }

  /** One container, at `obj` or at the given matrix. */
  container(kind: GoodsKind, batchId: string, product: ProductId | null, matrix = obj.matrix): void {
    let p = this.goods.get(kind);
    if (!p) {
      p = new Pool(simplified(goodsModel(kind), SMALL), 512, true);
      this.goods.set(kind, p);
      this.group.add(...p.meshes);
    }
    p.put(matrix, tintOf(kind, batchId, product, tint));
  }

  vehicle(type: VehicleType, m: Shown): THREE.Matrix4 {
    pose(m.x, m.y, m.z, -m.heading, m.pitch);
    this.bodies.get(type)!.put(obj.matrix, null);
    const { wheels, radius } = vehicleModel(type);
    const pool = this.wheels.get(type)!;
    const turn = -(m.odo / radius) % (Math.PI * 2);
    for (const w of wheels) {
      local.makeRotationZ(turn).setPosition(w.x, radius, w.z);
      pool.put(child.multiplyMatrices(obj.matrix, local), null);
    }
    return obj.matrix;
  }

  /** Lets a batch be found and clicked, and marks it in the flow view. */
  mark(
    batchId: string,
    x: number,
    y: number,
    z: number,
    angle: number,
    size: readonly [number, number, number],
    color: string | null,
  ): void {
    let at = drawnAt.get(batchId);
    if (!at) drawnAt.set(batchId, (at = new THREE.Vector3()));
    at.set(x, y, z);
    if (this.n >= MARKS) return;
    pose(x, y, z, angle, 0);
    obj.scale.set(...size);
    obj.updateMatrix();
    this.picks.setMatrixAt(this.n, obj.matrix);
    this.ids[this.n] = batchId;
    obj.position.y += 0.03;
    if (color) obj.scale.set(size[0] + 0.2, 0.05, size[2] + 0.2);
    else obj.scale.setScalar(0);
    obj.updateMatrix();
    this.marks.setMatrixAt(this.n, obj.matrix);
    this.marks.setColorAt(this.n, tint.set(color ?? '#000000'));
    this.n++;
  }

  clear(): void {
    drawnAt.clear();
    this.n = this.fixed = 0;
    for (const p of this.pools()) p.clear();
  }
  /** What has been put so far stays until the next clear. */
  markFixed(): void {
    this.fixed = this.n;
    this.fixedIds = [...drawnAt.keys()];
    for (const p of this.pools()) p.markFixed();
  }
  rewind(): void {
    this.n = this.fixed;
    if (drawnAt.size > this.fixedIds.length) {
      const keep = new Set(this.fixedIds);
      for (const id of drawnAt.keys()) if (!keep.has(id)) drawnAt.delete(id);
    }
    for (const p of this.pools()) p.rewind();
  }
  finish(marks: boolean): void {
    for (const p of this.pools()) p.finish();
    this.picks.count = this.n;
    this.picks.instanceMatrix.needsUpdate = true;
    this.marks.count = this.n;
    this.marks.visible = marks && this.n > 0;
    if (!this.marks.visible) return;
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
  }
  dispose(): void {
    for (const p of this.pools()) p.dispose();
    for (const m of [this.marks, this.picks]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

/** Places `obj`, at its natural size. */
function pose(x: number, y: number, z: number, yaw: number, pitch: number): void {
  obj.position.set(x, y, z);
  obj.rotation.set(0, yaw, pitch);
  obj.scale.setScalar(1);
  obj.updateMatrix();
}

const floorOf = (floorId: string | null) => (floorId ? floorY(floorId.slice(0, 2) as 'F1', floorId) : 0);

/** The containers of one batch on its stand. */
function putStanding(field: GoodsField, s: Standing, models: boolean, far: boolean): void {
  let [cx, cz, top] = [0, 0, 0];
  for (const [x, y, z] of s.spots) {
    cx += x / s.spots.length;
    cz += z / s.spots.length;
    top = Math.max(top, y);
    if (!models) continue;
    pose(x, y, z, 0, 0);
    field.container(s.kind, s.batchId, s.product);
  }
  const y = floorOf(s.floorId);
  const k = far ? FAR_SCALE : 1;
  field.mark(s.batchId, cx, y, cz, 0, [1.12 * k, Math.max(0.5, top + 0.34 - y), 0.9 * k], s.color);
}

/** What goods stand on in front of the machines of the open floor. The docks have roller beds (see the yard). */
function putFurniture(field: GoodsField, floorId: string | null, places: PlacementMap): void {
  for (const m of MACHINES) {
    if (m.floorId !== floorId) continue;
    const y = floorOf(floorId);
    for (const k of standsOf(m.id)) {
      const [x, , z] = onStand(m.id, k, 0, places);
      const [x2, , z2] = onStand(m.id, k, 3, places);
      pose((x + x2) / 2, y, (z + z2) / 2, 0, 0);
      field.container('STAND', '', null);
    }
  }
}

/** Pallets on their way between the dock and a truck that stands there with its back open, and those on board. */
function putTruckPallets(field: GoodsField, shown: FlowLive): void {
  for (const { pallet, at } of truckPallets(shown, playback.trucks()))
    for (let j = 0; j < Math.min(pallet.containers, STAND_CAPACITY); j++) {
      const [dx, dy, dz] = stackSpot(j, STACK);
      pose(at.x + dx, at.y + dy, at.z + dz, 0, 0);
      field.container(pallet.material, pallet.batchId, pallet.product);
    }
}

/** The load of a vehicle: on its deck, or on the way between the deck and the stand. */
function putCargo(
  field: GoodsField,
  type: VehicleType,
  m: Shown,
  c: Load,
  stands: Stands,
  deck: THREE.Matrix4,
  seen: { vehicle: boolean; stand: boolean },
): void {
  // What was put down before this message stands there already.
  const n = c.unloading ? c.before : c.containers;
  // Containers are the same either way round, so they never turn more than a quarter.
  const yaw = ((((-m.heading + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const share = onBoard(i, c.aboard);
    if (!(share > 0 ? seen.vehicle : seen.stand)) continue;
    const [x, y, z] = cargoSpot(type, i);
    local.makeTranslation(x, y, z);
    child.multiplyMatrices(deck, local);
    if (share < 1) {
      const id = c.unloading ? c.to : c.from;
      if (!id) continue;
      const spot = handlingSpot(
        stands,
        c.unloading ? 'UNLOAD' : 'LOAD',
        id,
        c.material,
        n - 1 - i,
        c.batchId,
      );
      point.setFromMatrixPosition(child);
      const k = share * share * (3 - 2 * share);
      pose(
        spot[0] + (point.x - spot[0]) * k,
        spot[1] + (point.y - spot[1]) * k,
        spot[2] + (point.z - spot[2]) * k,
        yaw * k,
        m.pitch * k,
      );
      field.container(c.material, c.batchId, c.product);
    } else field.container(c.material, c.batchId, c.product, child);
  }
}

const floorIdOf = (id: string | null) => (id ? (machineById.get(id)?.floorId ?? null) : null);
const departmentOf = (id: string | null) => (id ? machineById.get(id)?.departmentId : undefined);

/** Every visible batch and vehicle, drawn from what the server reports. Nothing here moves by itself. */
export function Goods() {
  const field = useMemo(() => new GoodsField(), []);
  useRelease(field, () => field.dispose());
  useEffect(() => () => playback.clear(), []);
  const built = useRef<unknown[]>([]);
  const places = useRef<Stands | null>(null);

  useFrame(({ clock }, rawDt) => {
    const { live, placements } = useLive.getState();
    const { showFlow, flowMode, flowFilter, route } = useUi.getState();
    const { shown: floorId } = useStage.getState();
    if (!live) return;
    const now = clock.elapsedTime;
    playback.receive(live.flow, now);
    playback.tick(now, Math.min(rawDt, 0.1), simRunning());
    const flow = playback.shown!;
    const live3d = showFlow && flowMode === 'live';
    const inside = floorId !== null;
    // The product route highlights; the live view filters.
    const filter = !showFlow
      ? NO_FILTER
      : flowMode === 'live'
        ? flowFilter
        : { ...NO_FILTER, product: route };
    const far = !inside && showFlow;
    const key = [flow, playback.playing, placements, floorId, inside, showFlow, flowMode, flowFilter, route];
    const same = key.every((v, i) => v === built.current[i]);

    if (!same) {
      built.current = key;
      field.clear();
      const trucked = truckedIn(playback.playing);
      const { goods, stands } = standing(
        flow,
        placements,
        (b) => matches(b, filter),
        playback.handled(),
        trucked,
      );
      places.current = stands;
      for (const s of goods) {
        const visible = s.floorId === null || (inside ? s.floorId === floorId : live3d);
        // From afar, what stands inside a building is only marked.
        if (visible) putStanding(field, s, inside || s.floorId === null, far);
      }
      putFurniture(field, inside ? floorId : null, placements);
      field.markFixed();
    } else field.rewind();
    if (flow.trucks) putTruckPallets(field, flow);

    for (const v of live.flow.vehicles) {
      const m = motions.get(v.id);
      if (!m) continue;
      // Out of doors, on the open floor, or inside a building that is shown as a plan.
      const visible = inTheOpen(m) || (inside ? onFloor(m, floorId) : live3d);
      if (visible) vehicleMatrix.copy(field.vehicle(v.type, m));
      for (const c of m.loads) {
        const batch = {
          id: c.batchId,
          material: c.material,
          product: c.product,
          status: 'IN_TRANSIT' as const,
          departmentId: null,
        };
        const shown =
          matches(batch, { ...filter, departmentId: null }) &&
          (!filter.departmentId || [c.from, c.to].some((id) => departmentOf(id) === filter.departmentId));
        if (!shown) continue;
        const at = floorIdOf(c.unloading ? c.to : c.from);
        const stand = at === null || (inside ? at === floorId : live3d);
        putCargo(field, v.type, m, c, places.current!, vehicleMatrix, { vehicle: visible, stand });
        if (!visible || c.aboard === 0) continue;
        const k = far ? FAR_SCALE : 1;
        const [l, w] = VEHICLES[v.type].size;
        const color = categoryColor(c.material, v.status === 'BLOCKED' ? 'BLOCKED' : 'IN_TRANSIT');
        field.mark(c.batchId, m.x, m.y, m.z, -m.heading, [l * k, 1.1, w * k], color);
      }
    }
    field.finish(showFlow);
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    const id = e.object === field.picks && e.instanceId !== undefined ? field.ids[e.instanceId] : undefined;
    if (!id || e.delta > 4) return;
    e.stopPropagation();
    useUi.getState().selectBatch(id);
  };
  return (
    <primitive
      object={field.group}
      onClick={pick}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    />
  );
}
