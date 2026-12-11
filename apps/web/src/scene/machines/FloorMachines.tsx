import { useFrame } from '@react-three/fiber';
import {
  type FloorDef,
  machineById,
  type MachineDef,
  MACHINES,
  type WarehouseDef,
  WAREHOUSES,
} from '@twin/shared';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { type Quality, useUi } from '../../store/ui';
import type { Lod } from '../kit';
import { asrsBeacon, Warehouse3D } from '../warehouse/Warehouse3D';
import { machineModel, MODEL_OVERRIDES, type ModelType, variantOf } from './index';
import { MachineBatch } from './MachineBatch';
import { MachineFrame } from './MachineFrame';
import { type Marked, StatusMarkers } from './StatusMarkers';

export const LOD: Record<Quality, Lod> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

const frustum = new THREE.Frustum();
const projection = new THREE.Matrix4();

const modelOf = (d: MachineDef, lod: Lod) =>
  d.type === 'asrs' ? null : machineModel(d.type, variantOf(d), lod);

/** All machines on a floor. */
export function FloorMachines({ floor }: { floor: FloorDef }) {
  const placements = useLive((s) => s.placements);
  const departmentId = useUi((s) => s.departmentId);
  const lod = LOD[useUi((s) => s.quality)];
  const machines = useMemo(() => MACHINES.filter((m) => m.floorId === floor.id), [floor.id]);
  const stores = useMemo(
    () => WAREHOUSES.filter((w: WarehouseDef) => machineById.get(w.machineId)?.floorId === floor.id),
    [floor.id],
  );

  const scene = useMemo(() => {
    const groups = new Map<string, MachineDef[]>();
    for (const d of machines) {
      if (d.type === 'asrs' || MODEL_OVERRIDES[d.type]) continue;
      const key = `${d.type}:${variantOf(d)}`;
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    const batches = [...groups.values()].map(
      (defs) => new MachineBatch(defs, machineModel(defs[0]!.type as ModelType, variantOf(defs[0]!), lod)),
    );
    const marked: Marked[] = machines.map((def) => ({
      def,
      beacon: modelOf(def, lod)?.beacon ?? asrsBeacon(stores.find((w) => w.machineId === def.id)!),
    }));
    const markers = new StatusMarkers(marked);
    const root = new THREE.Group();
    root.add(markers.group, ...batches.map((b) => b.group));
    return { root, batches, markers };
  }, [machines, stores, lod]);

  useEffect(
    () => () => {
      scene.batches.forEach((b) => b.dispose());
      scene.markers.dispose();
    },
    [scene],
  );
  useLayoutEffect(() => {
    scene.batches.forEach((b) => b.place(placements));
    scene.markers.place(placements);
  }, [scene, placements]);
  useLayoutEffect(() => scene.markers.setHighlight(departmentId), [scene, departmentId]);

  useFrame(({ camera, clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const b of scene.batches) b.update(dt, frustum, scene.root.matrixWorld);
    scene.markers.update(clock.elapsedTime);
  });

  return (
    <>
      <primitive object={scene.root} />
      {machines.map((m) => {
        const model = modelOf(m, lod);
        return model ? <MachineFrame key={m.id} def={m} outline={model.fixed} /> : null;
      })}
      {stores.map((w) => (
        <Warehouse3D key={w.id} w={w} />
      ))}
    </>
  );
}
