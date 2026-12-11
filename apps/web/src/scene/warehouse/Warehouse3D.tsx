import { useFrame } from '@react-three/fiber';
import { machineById, slotCount, type WarehouseDef } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simRunning, statusOf, useLive } from '../../store/live';
import { Builder, range, type V3 } from '../kit';
import { STOPPED } from '../machines/drive';
import { MachineFrame } from '../machines/MachineFrame';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast, Parts } from '../Parts';
import { craneAt, CraneClock, newPose } from './crane';
import { BASE, BAY, LEVEL, RACK_D, RACK_X, slotPosition } from './slots';

const BLUE = '#2b5f9e';
const ORANGE = '#d9732a';

/** Where the status light of a storage system stands. */
export const asrsBeacon = (w: WarehouseDef): V3 => [3.5, 2.3, (w.bays * BAY) / 2 + 0.6];

function rackParts(w: WarehouseDef) {
  const b = new Builder(true);
  const len = w.bays * BAY;
  const h = BASE + w.levels * LEVEL;
  for (const side of [-1, 1]) {
    const cx = side * RACK_X;
    for (const i of range(w.bays + 1)) {
      const z = -len / 2 + i * BAY;
      for (const e of [-1, 1]) {
        const x = cx + (e * RACK_D) / 2;
        b.box('paint', BLUE, [0.1, h + 0.66, 0.1], [x, (h + 0.66) / 2, z]);
        b.box('dark', '#39424d', [0.22, 0.03, 0.22], [x, 0.015, z]);
        // upright protectors
        b.box('paint', '#dba91b', [0.14, 0.45, 0.14], [x, 0.24, z]);
      }
      for (const l of range(w.levels))
        b.box(
          'paint',
          BLUE,
          [RACK_D, 0.04, 0.04],
          [cx, BASE + l * LEVEL + 0.5, z],
          [0, 0, l % 2 ? 0.55 : -0.55],
        );
    }
    for (const l of range(w.levels)) {
      for (const e of [-1, 1]) {
        b.box('paint', ORANGE, [0.07, 0.13, len], [cx + (e * RACK_D) / 2, BASE + l * LEVEL - 0.09, 0]);
        b.fine(() => {
          for (const i of range(w.bays))
            b.box(
              'paint',
              '#eef2f5',
              [0.01, 0.07, 0.24],
              [cx + (e * RACK_D) / 2 + e * 0.042, BASE + l * LEVEL - 0.09, -len / 2 + (i + 0.5) * BAY],
            );
        });
      }
      b.fine(() => {
        for (const i of range(w.bays))
          for (const dz of [-0.45, 0.45])
            b.box(
              'metal',
              '#9aa5b1',
              [RACK_D, 0.04, 0.06],
              [cx, BASE + l * LEVEL - 0.03, -len / 2 + (i + 0.5) * BAY + dz],
            );
      });
    }
    for (const e of [-1, 1]) b.box('paint', ORANGE, [0.07, 0.1, len], [cx + (e * RACK_D) / 2, h + 0.15, 0]);
    // mesh on the outer face keeps goods in
    b.screen('#8f9aa6', len, h, [cx + side * (RACK_D / 2 + 0.06), h / 2 + 0.1, 0], 'x');
  }
  // ties across the aisle, above the crane; the top guide hangs from them
  for (const i of range(w.bays + 1))
    b.box('paint', BLUE, [RACK_X * 2 + RACK_D, 0.08, 0.08], [0, h + 0.62, -len / 2 + i * BAY]);
  // floor rail, power rail, top guide
  for (const x of [-0.07, 0.07]) b.box('metal', '#8e99a6', [0.05, 0.12, len + 4], [x, 0.06, 0.2]);
  b.box('dark', '#39424d', [0.4, 0.03, len + 4], [0, 0.015, 0.2]);
  b.box('metal', '#8e99a6', [0.14, 0.16, len + 4], [0, h + 0.5, 0.2]);
  b.box('paint', '#dba91b', [0.05, 0.1, len + 2], [RACK_X - RACK_D / 2 - 0.12, 0.35, 0]);
  for (const z of [-len / 2 - 1.2, len / 2 + 2.3]) {
    b.body('#b8352f', [0.3, 0.4, 0.3], [0, 0.35, z], 0.04); // end stops
    b.box('paint', BLUE, [0.12, h + 0.5, 0.12], [0, h / 2, z + Math.sign(z) * 0.3]);
  }
  // transfer stations: roller beds, side guides, photo eyes
  for (const s of [-1, 1]) {
    b.rollerBed(s * RACK_X, len / 2 + 0.15, len / 2 + 2.75, 0.8, 1.35);
    for (const e of [-1, 1])
      b.box('paint', '#dba91b', [0.05, 0.1, 2.6], [s * RACK_X + e * 0.72, 0.9, len / 2 + 1.45]);
    b.box('dark', '#20262e', [0.08, 0.2, 0.08], [s * RACK_X + 0.76, 1.0, len / 2 + 2.5]);
    b.motor(s * RACK_X + 0.2, 0.4, len / 2 + 1.5, 'x', 0.8);
    b.hazard([1.35, 0.08, 0.02], [s * RACK_X, 0.55, len / 2 + 2.78]);
  }
  // fence and operator station between the two beds
  for (const x of [-1.4, -0.5, 0.5, 1.4])
    b.box('paint', '#dba91b', [0.06, 2.1, 0.06], [x, 1.05, len / 2 + 2.6]);
  b.screen('#8f9aa6', 2.8, 2.0, [0, 1.1, len / 2 + 2.6], 'z');
  b.box('paint', '#dba91b', [2.86, 0.06, 0.06], [0, 2.1, len / 2 + 2.6]);
  b.screenUnit([0, 1.35, len / 2 + 2.72], 0);
  b.cabinet(3.35, len / 2 + 0.9, 0.5, 1.7, 0.9);
  return b.build();
}

const mastParts = (h: number) => {
  const b = new Builder();
  const yellow = '#d9a528';
  // travelling frame: a low beam between two bogies, so that the carriage can go down to the lowest level
  b.box('paint', yellow, [0.6, 0.07, 2.5], [0, 0.16, 0]);
  for (const s of [-1, 1]) {
    b.body(yellow, [0.6, 0.34, 0.5], [0, 0.32, s * 1.0], 0.05);
    b.cyl('metal', '#59636f', 0.18, 0.1, [0, 0.3, s * 1.05], 'x', 18);
    // masts with guide rails and hoist ropes, clear of the load between them
    b.box('paint', yellow, [0.2, h, 0.2], [0, h / 2 + 0.2, s * 0.85]);
    for (const x of [-0.12, 0.12])
      b.box('metal', '#aeb9c4', [0.04, h - 0.3, 0.06], [x, h / 2 + 0.3, s * 0.85]);
    for (const x of [-0.05, 0.05])
      b.cyl('dark', '#20262e', 0.012, h - 0.2, [x, h / 2 + 0.2, s * 0.735], 'y', 5);
    // rollers on either side of the top guide
    for (const x of [-0.14, 0.14]) b.cyl('metal', '#59636f', 0.07, 0.1, [x, h + 0.44, s * 0.8], 'y', 14);
  }
  b.box('paint', yellow, [0.4, 0.16, 2.1], [0, h + 0.28, 0]);
  b.body('#c3ccd6', [0.5, 1.1, 0.42], [0, 1.1, 1.2], 0.04);
  b.box('glow', '#2aa7c9', [0.3, 0.12, 0.01], [0, 1.35, 1.415]);
  b.motor(0, 0.72, -1.15, 'x', 0.9);
  b.hazard([0.58, 0.1, 0.02], [0, 0.32, 1.255]);
  return b.build();
};

/** Carriage between the masts. Its origin is the level of the fork tops, where a pallet stands. */
const carriageParts = () => {
  const b = new Builder();
  b.box('dark', '#39424d', [1.0, 0.06, 1.4], [0, -0.11, 0]);
  for (const s of [-1, 1]) {
    b.box('paint', '#d9a528', [0.34, 0.8, 0.04], [0, 0.26, s * 0.725]);
    b.box('metal', '#8e99a6', [1.2, 0.05, 0.2], [0, -0.06, s * 0.28]);
  }
  b.box('glow', '#2fa37a', [0.06, 0.06, 0.02], [0, 0.6, 0.75]);
  return b.build();
};
/** Telescopic forks: the middle stage goes half the way, the blades all of it. They fit between the pallet runners. */
const stageParts = () => {
  const b = new Builder();
  for (const s of [-1, 1]) b.box('metal', '#aeb9c4', [1.25, 0.04, 0.16], [0, -0.015, s * 0.28]);
  return b.build();
};
const bladeParts = () => {
  const b = new Builder();
  for (const s of [-1, 1]) b.box('metal', '#d6dde4', [1.25, 0.06, 0.13], [0, 0.04, s * 0.28]);
  return b.build();
};

/** A unit load on its pallet. Vertex colours are multiplied by the item colour of each instance. */
const loadGeometry = (() => {
  const b = new Builder();
  for (const x of [-0.29, 0.29])
    for (const z of [-0.33, 0.33])
      for (const [y, c] of [
        [-0.2, '#ffffff'],
        [0.19, '#e9e9e9'],
      ] as const)
        b.box('paint', c, [0.55, 0.37, 0.63], [x, y, z]);
  for (const z of [-0.33, 0.33]) b.box('paint', '#777777', [1.14, 0.765, 0.03], [0, 0, z]);
  return b.build()[0]!.geometry.translate(0, 0.51, 0);
})();
/** Pallet open toward the aisle: the runners lie along x. Both geometries stand on y = 0. */
const palletGeometry = (() => {
  const b = new Builder();
  for (const x of [-0.54, -0.27, 0, 0.27, 0.54]) b.box('fabric', '#9a7850', [0.17, 0.03, 1.4], [x, 0.105, 0]);
  for (const z of [-0.6, 0, 0.6]) b.box('fabric', '#80623f', [1.25, 0.09, 0.1], [0, 0.045, z]);
  return b.build()[0]!.geometry;
})();
const loadMaterial = new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true });
const matrix = new THREE.Matrix4();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const color = new THREE.Color();
const CARDBOARD = new THREE.Color('#b99b6f');
/** Item colour toned down, so that full racks read as goods rather than as signage. */
const loadColor = (hex: string) => color.set(hex).lerp(CARDBOARD, 0.4);

/** Pallets and stacker crane, straight from what the server says is in the slots and what the crane is doing. */
function Storage({ w }: { w: WarehouseDef }) {
  const n = slotCount(w);
  const h = BASE + w.levels * LEVEL;
  const parts = useMemo(
    () => ({ mast: mastParts(h), carriage: carriageParts(), stage: stageParts(), blades: bladeParts() }),
    [h],
  );
  useEffect(
    () => () =>
      Object.values(parts)
        .flat()
        .forEach((p) => p.geometry.dispose()),
    [parts],
  );
  const loads = useRef<THREE.InstancedMesh>(null);
  const pallets = useRef<THREE.InstancedMesh>(null);
  const mast = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const stage = useRef<THREE.Group>(null);
  const blades = useRef<THREE.Group>(null);
  /** What the instances show: the item in each slot, and the pallet the crane moves as the last one. */
  const shown = useRef({ slots: null as number[] | null, taken: -1, item: '' });
  const clock = useMemo(() => new CraneClock(), []);
  const pose = useMemo(newPose, []);

  useFrame((_, rawDt) => {
    const [l, p] = [loads.current, pallets.current];
    const live = useLive.getState().live?.warehouses.find((x) => x.id === w.id);
    if (!l || !p || !live || !mast.current || !carriage.current || !stage.current || !blades.current) return;
    const status = statusOf(w.machineId);
    clock.advance(live, Math.min(rawDt, 0.1), simRunning() && !STOPPED.has(status));
    const move = clock.move;
    if (move) craneAt(w, move, clock.p, pose);

    mast.current.position.z = pose.z;
    carriage.current.position.y = pose.y;
    stage.current.position.x = pose.x / 2;
    blades.current.position.x = pose.x;

    // The pallet under way is drawn on its own, so its slot is empty until it has been put there.
    const s = shown.current;
    const moving = move !== null && clock.p < 1;
    const taken = moving ? move.slot : -1;
    if (live.slots !== s.slots || taken !== s.taken) {
      live.slots.forEach((v, i) => {
        const item = i === taken ? undefined : w.items[v];
        const at = slotPosition(w, i);
        const m = item ? matrix.makeTranslation(at.x, at.y, at.z) : HIDDEN;
        l.setMatrixAt(i, m);
        p.setMatrixAt(i, m);
        l.setColorAt(i, loadColor(item?.color ?? '#000000'));
      });
      s.slots = live.slots;
      s.taken = taken;
      if (l.instanceColor) l.instanceColor.needsUpdate = true;
    }
    const m = moving ? matrix.makeTranslation(...pose.load) : HIDDEN;
    l.setMatrixAt(n, m);
    p.setMatrixAt(n, m);
    if (move && move.itemId !== s.item) {
      s.item = move.itemId ?? '';
      l.setColorAt(n, loadColor(w.items.find((i) => i.id === s.item)?.color ?? '#888888'));
      if (l.instanceColor) l.instanceColor.needsUpdate = true;
    }
    l.instanceMatrix.needsUpdate = true;
    p.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={pallets}
        args={[palletGeometry, MATERIALS.fabric, n + 1]}
        frustumCulled={false}
        receiveShadow
        raycast={noRaycast}
      />
      <instancedMesh
        ref={loads}
        args={[loadGeometry, loadMaterial, n + 1]}
        frustumCulled={false}
        castShadow
        receiveShadow
        raycast={noRaycast}
      />
      <group ref={mast} userData={{ crane: w.machineId }}>
        <Parts parts={parts.mast} />
        <group ref={carriage}>
          <Parts parts={parts.carriage} />
          <group ref={stage}>
            <Parts parts={parts.stage} />
          </group>
          <group ref={blades}>
            <Parts parts={parts.blades} />
          </group>
        </group>
      </group>
    </>
  );
}

export function Warehouse3D({ w }: { w: WarehouseDef }) {
  const def = machineById.get(w.machineId)!;
  const racks = useMemo(() => rackParts(w), [w]);
  useEffect(() => () => racks.forEach((p) => p.geometry.dispose()), [racks]);
  return (
    <MachineFrame def={def}>
      <Parts parts={racks} />
      <Storage w={w} />
    </MachineFrame>
  );
}
