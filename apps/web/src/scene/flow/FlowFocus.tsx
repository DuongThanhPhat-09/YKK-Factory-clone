import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  type BatchDto,
  buildingById,
  handover,
  machineById,
  materialById,
  type PlacementMap,
  type Point3,
  PROFILES,
} from '@twin/shared';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { useLive } from '../../store/live';
import { useTrace } from '../../store/trace';
import { useUi } from '../../store/ui';
import { floorY } from '../camera/views';
import { Label } from '../Label';
import { noRaycast } from '../Parts';
import { drawnAt } from './FlowGoods';
import { CAUSE, CATEGORY, categoryColor, matches, onFloor, pathOf } from './where';

const PAST = CATEGORY.intermediate;
const NEXT = CATEGORY.finished;

interface Stroke {
  path: readonly Point3[];
  color: string;
}

/** Lines along transport paths. On an open floor, only the stretches on that floor. */
function Strokes({ strokes, width, opacity }: { strokes: Stroke[]; width: number; opacity: number }) {
  const floorId = useUi((s) => (s.entered ? s.floorId : null));
  const { points, colors } = useMemo(() => {
    const points: Point3[] = [];
    const colors: [number, number, number][] = [];
    const c = new THREE.Color();
    for (const s of strokes) {
      c.set(s.color);
      for (let i = 1; i < s.path.length; i++) {
        const ends = [s.path[i - 1]!, s.path[i]!];
        if (floorId && !ends.every(([x, y, z]) => onFloor({ x, y, z }, floorId))) continue;
        for (const [x, y, z] of ends) {
          points.push([x, y + 0.12, z]);
          colors.push([c.r, c.g, c.b]);
        }
      }
    }
    return { points, colors };
  }, [strokes, floorId]);
  if (points.length === 0) return null;
  return (
    <Line
      points={points}
      vertexColors={colors}
      segments
      lineWidth={width}
      transparent
      opacity={opacity}
      depthTest={false}
      toneMapped={false}
      renderOrder={20}
      raycast={noRaycast}
    />
  );
}

/** Where every delivery that is under way goes. */
function ActivePaths() {
  const placements = useLive((s) => s.placements);
  const filter = useUi((s) => s.flowFilter);
  const routes = useLive((s) => {
    const seen = new Set<string>();
    for (const t of s.live?.flow.transports ?? []) {
      const status = t.held ? 'BLOCKED' : 'IN_TRANSIT';
      const departmentId = filter.departmentId
        ? ([t.from, t.to]
            .map((m) => machineById.get(m)?.departmentId ?? null)
            .find((d) => d === filter.departmentId) ?? null)
        : null;
      if (matches({ id: t.batchId, material: t.material, product: t.product, status, departmentId }, filter))
        seen.add(`${t.from}>${t.to}>${categoryColor(t.material, status)}`);
    }
    return [...seen].sort().join();
  });
  const strokes = useMemo(
    () =>
      routes.split(',').flatMap((r): Stroke[] => {
        const [from, to, color] = r.split('>');
        return from && to && color ? [{ path: pathOf({ from, to }, placements).path, color }] : [];
      }),
    [routes, placements],
  );
  return <Strokes strokes={strokes} width={1.6} opacity={0.55} />;
}

function spotOf(b: Pick<BatchDto, 'machineId'>, places: PlacementMap): [number, number, number] | null {
  const m = b.machineId ? machineById.get(b.machineId) : undefined;
  if (!m) return null;
  const [bx, bz] = buildingById.get(m.buildingId)!.position;
  const [x, z] = handover(m.id, 'in', places);
  return [x + bx, floorY(m.buildingId, m.floorId), z + bz];
}

const ringMaterial = new THREE.MeshBasicMaterial({
  color: '#ffffff',
  toneMapped: false,
  depthTest: false,
  transparent: true,
  opacity: 0.95,
  side: THREE.DoubleSide,
});
const ringGeometry = new THREE.RingGeometry(0.85, 0.95, 48).rotateX(-Math.PI / 2);
const beamGeometry = new THREE.CylinderGeometry(0.018, 0.018, 2.6, 8).translate(0, 1.3, 0);

/** Marks the selected batch, its past journey, and where what was made from it went. */
function BatchFocus({ id }: { id: string }) {
  const detail = useTrace((s) => (s.detail?.batch.id === id ? s.detail : null));
  const placements = useLive((s) => s.placements);
  const live = useLive((s) => s.live?.flow.batches.find((b) => b.id === id) ?? null);
  const trip = useLive(
    useShallow((s) => {
      const t = s.live?.flow.transports.find((x) => x.batchId === id);
      return t ? { from: t.from, to: t.to } : null;
    }),
  );
  const batch = live ?? detail?.batch ?? null;
  const group = useRef<THREE.Group>(null);

  const strokes = useMemo(() => {
    const out: Stroke[] = [];
    const seen = new Set<string>();
    const byId = new Map(detail?.nodes.map((n) => [n.batch.id, n]));
    for (const l of detail?.links ?? []) {
      const a = byId.get(l.parentId);
      const b = byId.get(l.childId);
      const from = a?.batch.machineId;
      const to = b?.batch.machineId;
      if (!a || !b || !from || !to || from === to || !machineById.has(from) || !machineById.has(to)) continue;
      const key = `${from}>${to}`;
      if (seen.has(key) || seen.size > 60) continue;
      seen.add(key);
      out.push({ path: pathOf({ from, to }, placements).path, color: b.level > 0 ? NEXT : PAST });
    }
    if (trip) out.push({ path: pathOf(trip, placements).path, color: '#ffffff' });
    return out;
  }, [detail, trip, placements]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const at = drawnAt.get(id);
    const { entered, floorId } = useUi.getState();
    if (at) g.position.copy(at);
    else {
      const spot = batch ? spotOf(batch, placements) : null;
      if (spot) g.position.set(...spot);
      g.visible = spot !== null;
      if (!spot) return;
    }
    g.visible = !entered || !floorId || onFloor(g.position, floorId);
    g.scale.setScalar(entered ? 1 : 2.4);
  });

  return (
    <>
      <Strokes strokes={strokes} width={3} opacity={0.9} />
      <group ref={group}>
        <mesh
          geometry={ringGeometry}
          material={ringMaterial}
          position={[0, 0.08, 0]}
          renderOrder={21}
          raycast={noRaycast}
        />
        <mesh geometry={beamGeometry} material={ringMaterial} renderOrder={21} raycast={noRaycast} />
        {batch && (
          <Label position={[0, 3, 0]} z={40} interactive={false}>
            <div
              className="whitespace-nowrap rounded-md border border-white/70 px-2 py-1 text-[11px] text-ink shadow-lg"
              style={{ background: 'rgba(9,15,26,.94)' }}
            >
              <b className="font-mono">{batch.id}</b> {materialById.get(batch.material)!.name}
              <div className="text-ink-2">{batch.location}</div>
            </div>
          </Label>
        )}
      </group>
    </>
  );
}

/** Stages that hold up production, marked where they are. */
function Bottlenecks() {
  const floorId = useUi((s) => (s.entered ? s.floorId : null));
  const select = useUi((s) => s.selectMachine);
  const list = useLive((s) => s.live?.flow.bottlenecks);
  const placements = useLive((s) => s.placements);
  const shown = (list ?? [])
    .slice(0, 8)
    .map((b, i) => ({ b, rank: i + 1, m: machineById.get(b.machineId)! }))
    .filter(({ m }) => !floorId || m.floorId === floorId);
  return (
    <>
      {shown.map(({ b, rank, m }) => {
        const [bx, bz] = buildingById.get(m.buildingId)!.position;
        const p = placements[m.id] ?? m;
        const { footprint, height } = PROFILES[m.type];
        const y = floorY(m.buildingId, m.floorId);
        const color = CAUSE[b.cause].color;
        return (
          <group key={b.stageId} position={[bx + p.x, y, bz + p.z]}>
            <mesh
              rotation={[-Math.PI / 2, 0, (p.rotation * Math.PI) / -180]}
              position={[0, 0.06, 0]}
              renderOrder={19}
              raycast={noRaycast}
            >
              <planeGeometry args={[footprint[0] + 0.8, footprint[1] + 0.8]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.4}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <Label position={[0, height + 1.2, 0]} z={35}>
              <button
                onClick={() => select(m.id)}
                title={b.evidence}
                className="whitespace-nowrap rounded-md border-2 px-2 py-1 text-left text-[11px] text-ink shadow-lg"
                style={{ background: 'rgba(9,15,26,.94)', borderColor: color }}
              >
                <b>
                  {rank}. {b.stage}
                </b>
                <div className="text-ink-2">{CAUSE[b.cause].label}</div>
              </button>
            </Label>
          </group>
        );
      })}
    </>
  );
}

export function FlowFocus() {
  const batchId = useUi((s) => s.batchId);
  const live = useUi((s) => s.showFlow && s.flowMode === 'live');
  const showBottlenecks = useUi((s) => s.showBottlenecks);
  return (
    <>
      {live && !batchId && <ActivePaths />}
      {batchId && <BatchFocus key={batchId} id={batchId} />}
      {showBottlenecks && <Bottlenecks />}
    </>
  );
}
