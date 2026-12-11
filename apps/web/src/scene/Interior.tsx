import { buildingById, departmentById, departmentsOnFloor, type FloorDef } from '@twin/shared';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { floorTexture } from './building/floorTexture';
import { Bays } from './building/Logistics';
import { Shell } from './building/Shell';
import { DepartmentZones } from './effects/DepartmentZones';
import { FloorFlow } from './effects/FloorFlow';
import { floorProps } from './environment/props';
import { withLod } from './kit';
import { Label } from './Label';
import { FloorMachines, LOD } from './machines/FloorMachines';
import { noRaycast, Parts } from './Parts';

function DepartmentLabel({ id }: { id: string }) {
  const d = departmentById.get(id)!;
  const selected = useUi((s) => s.departmentId === id);
  const select = useUi((s) => s.selectDepartment);
  const oee = useLive((s) => Math.round((s.live?.kpis.departments[id]?.oee ?? 0) * 100));
  const alarms = useLive((s) => s.live?.kpis.departments[id]?.activeAlarms ?? 0);
}
