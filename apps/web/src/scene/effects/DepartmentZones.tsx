import { departmentsOnFloor, type FloorDef } from '@twin/shared';
import { useContext, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useRoutes } from '../../store/routes';
import { useUi } from '../../store/ui';
import { FloorContext, useFloorFrame } from '../floors/context';
import { noRaycast } from '../Parts';
import { onRoute, routeDepartments } from './routes';

/** Lights up department zones: briefly when a floor opens, and while a zone is selected or on a shown route. */
export function DepartmentZones({ floor }: { floor: FloorDef }) {
  const depts = useMemo(() => departmentsOnFloor(floor.id), [floor.id]);
  const selected = useUi((s) => (s.machineId ? null : s.departmentId));
  const showFlow = useUi((s) => s.showFlow);
  const product = useUi((s) => s.route);
  const { data } = useRoutes();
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
  const place = useContext(FloorContext);
  const age = useRef(0);
  const times = useRef(0);
  useFloorFrame((_, dt) => {
    if (place && place.times !== times.current) {
      times.current = place.times;
      age.current = 0;
    }
    age.current += dt;
    for (let i = 0; i < depts.length; i++) {
      const d = depts[i]!;
      // Zones sweep on one after another once the roof has gone.
      const t = age.current - 0.9 - i * 0.35;
      const flash = t > 0 && t < 1.8 ? Math.sin((t / 1.8) * Math.PI) * 0.34 : 0;
      const hold = selected === d.id ? 0.1 : onRoute(marked, d.id) ? 0.07 : 0;
      const m = materials[i]!;
      m.opacity += (Math.max(flash, hold) - m.opacity) * Math.min(1, dt * 6);
      m.visible = m.opacity > 0.004;
    }
  });
  return (
    <>
      {depts.map((d, i) => (
        <mesh
          key={d.id}
          material={materials[i]!}
          position={[(d.zone.x0 + d.zone.x1) / 2, 0.02, (d.zone.z0 + d.zone.z1) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={noRaycast}
          renderOrder={-1}
        >
          <planeGeometry args={[d.zone.x1 - d.zone.x0, d.zone.z1 - d.zone.z0]} />
        </mesh>
      ))}
    </>
  );
}
