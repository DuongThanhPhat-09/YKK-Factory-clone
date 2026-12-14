import { buildingById, departmentById, departmentsOnFloor, type FloorDef } from '@twin/shared';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';
import { CrossingLights } from './building/Ambience';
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
  const server = useLive((s) => s.source === 'server');
  const oee = useLive((s) => Math.round((s.live?.kpis.departments[id]?.oee ?? 0) * 100));
  const alarms = useLive((s) => s.live?.kpis.departments[id]?.activeAlarms ?? 0);
  return (
    <Label position={[(d.zone.x0 + d.zone.x1) / 2, 6.4, d.zone.z0 + 0.6]}>
      <button
        onClick={() => select(id)}
        className="flex items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold text-ink shadow-lg transition-colors hover:border-accent"
        style={{ background: 'rgba(9,15,26,.88)', borderColor: selected ? '#00d4ff' : 'rgba(90,112,150,.5)' }}
      >
        <i className="h-3 w-1 rounded-full" style={{ background: d.color }} />
        {d.name}
        {server && d.outputStage && <span className="tnum font-normal text-ink-2">OEE {oee}%</span>}
        {alarms > 0 && (
          <span className="tnum rounded bg-crit/20 px-1 text-[11px] text-red-300">{alarms}</span>
        )}
      </button>
    </Label>
  );
}

/** One open floor of a building. */
export function Interior({ floor }: { floor: FloorDef }) {
  const b = buildingById.get(floor.buildingId)!;
  const y = (floor.level - 1) * b.floorHeight;
  const quality = useUi((s) => s.quality);
  const showLabels = useUi((s) => s.showLabels);
  // Labels of other departments only distract from a machine close-up.
  const machineOpen = useUi((s) => s.machineId !== null);
  const placements = useLive((s) => s.placements);
  const walked = useLive((s) => s.live?.flow.people !== undefined);
  const { width, depth } = b;

  const floorMaterial = useMemo(() => {
    const map = floorTexture(floor, width, depth, placements, quality === 'LOW' ? 1536 : 3072, walked);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.7 });
  }, [floor, width, depth, placements, quality, walked]);
  useEffect(
    () => () => {
      floorMaterial.map?.dispose();
      floorMaterial.dispose();
    },
    [floorMaterial],
  );
  const props = useMemo(
    () => withLod(LOD[quality], () => floorProps(floor, width, depth)),
    [floor, width, depth, quality],
  );
  useEffect(() => () => props.forEach((p) => p.geometry.dispose()), [props]);

  return (
    <group position={[b.position[0], y + 0.25, b.position[1]]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        material={floorMaterial}
        receiveShadow
        raycast={noRaycast}
        renderOrder={-3}
      >
        <planeGeometry args={[width, depth]} />
      </mesh>
      <mesh position={[0, -0.21, 0]} receiveShadow raycast={noRaycast}>
        <boxGeometry args={[width + 0.6, 0.4, depth + 0.6]} />
        <meshStandardMaterial color="#59616a" roughness={0.8} />
      </mesh>
      <Shell b={b} floor={floor} />
      <Parts parts={props} />
      <DepartmentZones floor={floor} />
      <FloorMachines floor={floor} />
      <FloorFlow floor={floor} />
      <Bays floorId={floor.id} />
      {walked && <CrossingLights floorId={floor.id} />}
      {showLabels &&
        !machineOpen &&
        departmentsOnFloor(floor.id).map((d) => <DepartmentLabel key={d.id} id={d.id} />)}
    </group>
  );
}
