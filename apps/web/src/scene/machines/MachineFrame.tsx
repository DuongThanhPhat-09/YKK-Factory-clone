import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { type MachineDef, PROFILES, STATUS_COLORS } from '@twin/shared';
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { STATUS, StatusIcon } from '../../components/ui';
import { useT } from '../../i18n';
import { useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import type { Part } from '../kit';
import { Label } from '../Label';
import { noRaycast } from '../Parts';
import { MODEL_OVERRIDES } from './index';
import { PICK, pickRank, yields } from '../pick';
import { BoxOutline, Outline } from './Outline';

const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
const MACHINE_PICK = pickRank(PICK.machine);
const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** Asset supplied as a file. Used only for types listed in MODEL_OVERRIDES. */
export function GltfModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const copy = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={copy} />;
}

/** The interactive side of a machine: hit area, outline, label. Its geometry is drawn by MachineBatch. */
export const MachineFrame = memo(function MachineFrame({
  def,
  outline,
  children,
}: {
  def: MachineDef;
  /** Geometry to outline. Without it the bounding box is used. */
  outline?: Part[];
  children?: ReactNode;
}) {
  const t = useT();
  const status = useLive((s) => s.live?.machines[def.id]?.status ?? 'OFFLINE');
  const place = useLive((s) => s.placements[def.id]);
  // The machines of other floors are in the scene too, but out of sight and out of reach.
  const here = useStage((s) => s.shown === def.floorId);
  const selected = useUi((s) => s.machineId === def.id) && here;
  const showLabels = useUi((s) => s.showLabels);
  const select = useUi((s) => s.selectMachine);
  const focus = useUi((s) => s.focusMachine);
  const [over, setHover] = useState(false);
  const hover = over && here;
  const p = PROFILES[def.type];
  const [w, d] = p.footprint;

  useEffect(() => {
    if (!hover) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  const box = useMemo((): [number, number, number] => [w, p.height, d], [w, p.height, d]);
  const trouble = status === 'FAULT' || status === 'WARNING' || status === 'MAINTENANCE';
  const kind = selected ? 'selected' : 'hover';
  const url = MODEL_OVERRIDES[def.type];
  return (
    <group
      position={[place?.x ?? def.x, 0, place?.z ?? def.z]}
      rotation={[0, -((place?.rotation ?? def.rotation) * Math.PI) / 180, 0]}
    >
      <mesh
        geometry={unitBox}
        material={hitMaterial}
        position={[0, p.height / 2, 0]}
        scale={[w, p.height, d]}
        raycast={here ? THREE.Mesh.prototype.raycast : noRaycast}
        // The box takes in the stop button, and the people and goods at the machine: those go first (see pick.ts).
        userData={MACHINE_PICK}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (yields(e, PICK.machine)) return;
          e.stopPropagation();
          if (e.delta < 6) select(def.id);
        }}
        onDoubleClick={(e: ThreeEvent<MouseEvent>) => {
          if (yields(e, PICK.machine)) return;
          e.stopPropagation();
          focus(def.id);
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          const other = yields(e, PICK.machine);
          if (!other) e.stopPropagation();
          setHover(!other);
        }}
        onPointerOut={() => setHover(false)}
      />
      {url && <GltfModel url={url} />}
      {children}
      {(selected || hover) &&
        (outline ? <Outline parts={outline} kind={kind} /> : <BoxOutline size={box} kind={kind} />)}
      {/* A fault stays marked even with labels switched off. */}
      {here && (hover || selected || (trouble && showLabels) || status === 'FAULT') && (
        <Label position={[0, p.height + 0.9, 0]} z={selected || hover ? 25 : 20} interactive={false}>
          <div
            className={`whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-medium shadow-lg ${status === 'FAULT' ? 'pulse-crit' : ''}`}
            style={{ background: 'rgba(9,15,26,.92)', borderColor: STATUS_COLORS[status] }}
          >
            <span className="flex items-center gap-1.5 text-ink">
              <StatusIcon status={status} size={12} />
              {/* Names are long: spell them out only for the machine in question. */}
              {hover || selected ? t(def.name) : def.id}
              <span className="text-ink-2">{t(STATUS[status].label)}</span>
            </span>
          </div>
        </Label>
      )}
    </group>
  );
});
