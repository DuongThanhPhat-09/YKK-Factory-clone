import { useFrame } from '@react-three/fiber';
import { departmentsOnFloor, type FloorDef, type ProductRouteDto } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useResource } from '../../api';
import { useUi } from '../../store/ui';
import { noRaycast } from '../Parts';
import { onRoute, routeDepartments } from './routes';

/** Lights up department zones: briefly when a floor opens, and while a zone is selected or on a shown route. */
export function DepartmentZones({ floor }: { floor: FloorDef }) {
  const depts = useMemo(() => departmentsOnFloor(floor.id), [floor.id]);
  const selected = useUi((s) => (s.machineId ? null : s.departmentId));
  const showFlow = useUi((s) => s.showFlow);
  const product = useUi((s) => s.route);
  const { data } = useResource<ProductRouteDto[]>('/routes');
  const route = showFlow && product ? data?.find((r) => r.id === product) : undefined;
  const marked = useMemo(() => new Set(route ? routeDepartments(route) : []), [route]);
  const materials = useMemo(
    () =>
      depts.map(
        (d) =>
          new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0, depthWrite: false }),
      ),
    [depts],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const age = useRef(0);
}
