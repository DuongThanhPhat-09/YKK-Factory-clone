import { buildingById, departmentById, departmentsOnFloor, type FloorDef } from '@twin/shared';
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../store/live';
import { isDrawn, isNamed, useStage } from '../store/stage';
import { type Quality, useUi } from '../store/ui';
import { CrossingLights } from './building/Ambience';
import { Bays } from './building/Logistics';
import { Shell } from './building/Shell';
import { DepartmentZones } from './effects/DepartmentZones';
import { FloorFlow } from './effects/FloorFlow';
import { floorProps } from './environment/props';
import { FloorContext, type FloorPlace } from './floors/context';
import { type Keeper, type Kept, LOD, useDrawn } from './floors/keeper';
import { withLod } from './kit';
import { Label } from './Label';
import { FloorMachines } from './machines/FloorMachines';
import { noRaycast, Parts } from './Parts';
import { People } from './people/People';
import { useRelease } from './useRelease';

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

/** What stands on a floor whether or not it is seen. It is put together once. */
const Contents = memo(function Contents({
  floor,
  quality,
  surface,
}: {
  floor: FloorDef;
  quality: Quality;
  surface: THREE.Material;
}) {
  const b = buildingById.get(floor.buildingId)!;
  const walked = useLive((s) => s.live?.flow.people !== undefined);
  const { width, depth } = b;
  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        material={surface}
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
      <Props floor={floor} quality={quality} />
      <DepartmentZones floor={floor} />
      <FloorMachines floor={floor} />
      <FloorFlow floor={floor} />
      <Bays floorId={floor.id} />
      {walked && <CrossingLights floorId={floor.id} />}
    </>
  );
});

function Props({ floor, quality }: { floor: FloorDef; quality: Quality }) {
  const { width, depth } = buildingById.get(floor.buildingId)!;
  const parts = useMemo(
    () => withLod(LOD[quality], () => floorProps(floor, width, depth)),
    [floor, width, depth, quality],
  );
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return <Parts parts={parts} />;
}

const { updateMatrixWorld } = THREE.Object3D.prototype;

/** One floor of a building. It is in the scene all the time, and drawn while the stage says so. */
export function Interior({ kept, floor, keeper }: { kept: Kept; floor: FloorDef; keeper: Keeper }) {
  const b = buildingById.get(floor.buildingId)!;
  const y = (floor.level - 1) * b.floorHeight;
  const root = useRef<THREE.Group>(null);
  const crowd = useRef<THREE.Group>(null);
  const surface = useMemo(() => keeper.surface(kept), [keeper, kept]);
  useRelease(surface, (m) => {
    m.map?.dispose();
    m.dispose();
  });
  const complete = useDrawn((s) => s[floor.id] === kept.key);
  const seen = useStage((s) => isDrawn(s, floor.id)) && complete;
  const here = useStage((s) => s.shown === floor.id) && complete;
  const named = useStage((s) => isNamed(s, floor.id)) && complete;
  const walked = useLive((s) => s.live?.flow.people !== undefined);
  const showLabels = useUi((s) => s.showLabels);
  // Labels of other departments only distract from a machine close-up.
  const machineOpen = useUi((s) => s.machineId !== null);

  const place = useMemo(
    (): FloorPlace => ({ floorId: floor.id, quality: kept.quality, on: false, times: 0 }),
    [floor.id, kept.quality],
  );
  useLayoutEffect(() => {
    if (seen && !place.on) place.times++;
    place.on = seen;
  }, [place, seen]);

  useLayoutEffect(() => {
    const roots = [root.current, crowd.current].filter((g) => g !== null);
    // What is hidden does not move: no need to work out where it is.
    for (const g of roots)
      g.updateMatrixWorld = function (force) {
        if (this.visible || force) updateMatrixWorld.call(this, force);
      };
    keeper.placed(kept.key, roots);
  }, [keeper, kept.key, walked]);

  return (
    <FloorContext.Provider value={place}>
      <group ref={root} position={[b.position[0], y + 0.25, b.position[1]]} visible={seen}>
        <Contents floor={floor} quality={kept.quality} surface={surface} />
        {named &&
          showLabels &&
          !machineOpen &&
          departmentsOnFloor(floor.id).map((d) => <DepartmentLabel key={d.id} id={d.id} />)}
      </group>
      {walked && (
        <group ref={crowd} visible={here}>
          <People floorId={floor.id} />
        </group>
      )}
    </FloorContext.Provider>
  );
}
