import {
  type FloorDef,
  machineById,
  type MachineDef,
  MACHINES,
  type WarehouseDef,
  WAREHOUSES,
} from '@twin/shared';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { isDrawn, useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { useFloorFrame, useFloorQuality } from '../floors/context';
import { LOD } from '../floors/keeper';
import type { Lod } from '../kit';
import { degraded, nearer } from '../quality';
import { useRelease } from '../useRelease';
import { asrsBeacon, Warehouse3D } from '../warehouse/Warehouse3D';
import { machineModel, MODEL_OVERRIDES, type ModelType, variantOf } from './index';
import { MachineBatch } from './MachineBatch';
import { MachineControls } from './MachineControls';
import { drawnFar, firstFar } from './lod';
import { MachineFrame } from './MachineFrame';
import { type Marked, StatusMarkers } from './StatusMarkers';

/** The detailed and the simplified drawing of one group of machines. Only the one in use is updated. */
interface Pair {
  near: MachineBatch;
  far: MachineBatch | null;
  useFar: boolean;
}

const eye = new THREE.Vector3();

const frustum = new THREE.Frustum();
const projection = new THREE.Matrix4();

const modelOf = (d: MachineDef, lod: Lod) =>
  d.type === 'asrs' ? null : machineModel(d.type, variantOf(d), lod);

/** All machines on a floor. */
export function FloorMachines({ floor }: { floor: FloorDef }) {
  const placements = useLive((s) => s.placements);
  const departmentId = useUi((s) => s.departmentId);
  const lod = LOD[useFloorQuality()];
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
    const pairs: Pair[] = [...groups.values()].map((defs) => {
      const type = defs[0]!.type as ModelType;
      const near = new MachineBatch(defs, machineModel(type, variantOf(defs[0]!), lod));
      // At the lowest quality the detailed one is the simplified one.
      const far = lod > 0 ? new MachineBatch(defs, modelOf(defs[0]!, 0)!) : null;
      far?.hide();
      return { near, far, useFar: false };
    });
    const marked: Marked[] = machines.map((def) => ({
      def,
      beacon: modelOf(def, lod)?.beacon ?? asrsBeacon(stores.find((w) => w.machineId === def.id)!),
    }));
    const markers = new StatusMarkers(marked);
    const root = new THREE.Group();
    root.add(markers.group, ...pairs.flatMap((p) => [p.near.group, ...(p.far ? [p.far.group] : [])]));
    return { root, pairs, markers };
  }, [machines, stores, lod]);

  useRelease(scene, ({ pairs, markers }) => {
    for (const p of pairs) {
      p.near.dispose();
      p.far?.dispose();
    }
    markers.dispose();
  });
  useLayoutEffect(() => {
    for (const p of scene.pairs) {
      p.near.place(placements);
      p.far?.place(placements);
      // Placing poses both; only the one in use is drawn.
      (p.useFar ? p.near : p.far)?.hide();
    }
    scene.markers.place(placements);
  }, [scene, placements]);
  useLayoutEffect(() => scene.markers.setHighlight(departmentId), [scene, departmentId]);

  const seen = useRef(false);
  useFloorFrame(({ camera, clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    camera.getWorldPosition(eye);
    const parent = scene.root.matrixWorld;
    // A floor that comes into view has not been drawn either way lately, and while the camera is on its way there,
    // where it comes from says nothing about where it stops.
    const stage = useStage.getState();
    const drawn = isDrawn(stage, floor.id);
    const fresh = (drawn && !seen.current) || stage.phase === 'TRANSITIONING';
    seen.current = drawn;
    for (const p of scene.pairs) {
      const d = p.near.distanceTo(eye, parent) * nearer(degraded.level);
      const far = p.far !== null && (fresh ? firstFar(d) : drawnFar(d, p.useFar));
      if (far !== p.useFar) {
        // The one going out stops drawing; the one coming in is posed afresh by its update.
        p.near.hide();
        p.far?.hide();
        p.useFar = far;
      }
      (p.useFar ? p.far! : p.near).update(dt, frustum, parent);
    }
    scene.markers.update(clock.elapsedTime);
  });

  return (
    <>
      <primitive object={scene.root} />
      {machines.map((m) => {
        const model = modelOf(m, lod);
        return model ? <MachineFrame key={m.id} def={m} outline={model.fixed} /> : null;
      })}
      <MachineControls floorId={floor.id} machines={machines} />
      {stores.map((w) => (
        <Warehouse3D key={w.id} w={w} lod={lod} />
      ))}
    </>
  );
}
