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
}
