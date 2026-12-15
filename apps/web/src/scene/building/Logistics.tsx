import { useFrame } from '@react-three/fiber';
import {
  buildingById,
  DOOR_WIDTH,
  DOORS,
  FLEET,
  floorHeightOf,
  LANE_Z,
  LIFT_HALF,
  type FlowLive,
  type LiftDef,
  LIFTS,
  OUTWARD,
  RAMP_LENGTH,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { LANES } from '../effects/network';
import { motions, playback } from '../flow/FlowGoods';
import { onFloor } from '../flow/where';
import { Builder, type Part, range } from '../kit';
import { Parts } from '../Parts';

export const LANE_ROOF = 4.6;

/** Ramps and the covered lane between the buildings. Conceptual: no real site is laid out like this. */
export function yardParts(): Part[] {
  const b = new Builder();
  for (const d of DOORS) {
    const [ox, oz] = OUTWARD[d.side];
    const along = oz === 0;
    /** `out` from the wall, `side` along it. */
    const at = (out: number, y: number, side: number): [number, number, number] =>
      along ? [d.x + ox * out, y, d.z + side] : [d.x + side, y, d.z + oz * out];
    const size = (out: number, y: number, side: number): [number, number, number] =>
      along ? [out, y, side] : [side, y, out];
    // The door itself, its frame and its drive: see Doors.
    // ramp from the floor down to the yard
    const ramp = new THREE.BufferGeometry();
    const w = DOOR_WIDTH / 2;
    const p = [at(0, 0.25, -w), at(0, 0.25, w), at(RAMP_LENGTH, 0.002, -w), at(RAMP_LENGTH, 0.002, w)];
    const foot = [at(0, 0, -w), at(0, 0, w)];
    const faces = [
      [p[0], p[2], p[1], p[1], p[2], p[3]],
      [p[0], foot[0], p[2]],
      [p[1], p[3], foot[1]],
    ].flat() as [number, number, number][];
    const pos = faces.flat();
    ramp.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ramp.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    ramp.computeVertexNormals();
    // Seen from above whichever way its corners run.
    const n = ramp.attributes['normal'] as THREE.BufferAttribute;
    if (n.getY(0) < 0) {
      const a = ramp.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 3) {
        const [x, y, z] = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)];
        a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
        a.setXYZ(i + 2, x, y, z);
      }
      ramp.computeVertexNormals();
    }
    b.add('paint', '#8b9298', ramp);
    for (const s of [-1, 1])
      b.box('paint', '#dba91b', size(RAMP_LENGTH, 0.3, 0.08), at(RAMP_LENGTH / 2, 0.15, s * (w + 0.04)));
  }

  for (const { from, to } of LANES) {
    const cx = (from + to) / 2;
    const len = to - from;
    // lane: surface, edges, centre line
    b.box('paint', '#565c62', [len, 0.012, 3.4], [cx, 0.006, LANE_Z]);
    for (const z of [-1.7, 1.7]) b.box('paint', '#dba91b', [len, 0.016, 0.12], [cx, 0.008, LANE_Z + z]);
    for (let x = from + 1; x < to - 0.5; x += 1.6)
      b.box('paint', '#e6ecf1', [0.8, 0.016, 0.1], [x + 0.4, 0.009, LANE_Z]);
    // canopy, glazed so that the vehicles under it can be seen from above
    b.box('glass', '#9fd8f0', [len, 0.08, 4.6], [cx, LANE_ROOF, LANE_Z]);
    for (const z of [-2.2, 2.2]) {
      b.box('paint', '#59636f', [len, 0.22, 0.16], [cx, LANE_ROOF - 0.1, LANE_Z + z]);
      for (const x of [from + 3.2, cx, to - 3.2])
        b.box('paint', '#59636f', [0.18, LANE_ROOF, 0.18], [x, LANE_ROOF / 2, LANE_Z + z]);
    }
    for (let x = from + 0.8; x < to; x += 2.2)
      b.box('metal', '#8e99a6', [0.12, 0.14, 4.6], [x, LANE_ROOF, LANE_Z]);
    b.box('glow', '#fff0d6', [len - 2, 0.03, 0.1], [cx, LANE_ROOF - 0.2, LANE_Z]);
  }
  return b.build();
}

/** Painted parking bays. */
export function bayParts(floorId: string): Part[] {
  const b = new Builder();
  for (const v of FLEET) {
    if (v.floorId !== floorId) continue;
    const l = v.type === 'CART' ? 0.8 : 1.35;
    for (const s of [-1, 1]) {
      b.box('paint', '#2f8fb5', [1.4, 0.008, 0.06], [v.x, 0.006, v.z + s * l]);
      b.box('paint', '#2f8fb5', [0.06, 0.008, l * 2], [v.x + s * 0.7, 0.006, v.z]);
    }
  }
  return b.build();
}

// ------------------------------------------------------------------ goods lifts

const CAGE = 3.4;
/** How far a gate is raised to let a vehicle in. */
const GATE_LIFT = 2.2;

/**
 * The fixed part of a lift on one floor, around the middle of its platform. `front` is the way out. Where the platform
 * goes on to a floor above, the shaft is open up to `above`; the hoist stands over the last floor only.
 */
export function shaftParts(front: readonly [number, number], above: number | null): Part[] {
  const b = new Builder();
  const height = above ?? CAGE + 1.4;
  const h = LIFT_HALF + 0.1;
  const [fx, fz] = front;
  // the pit, seen when the platform is on another floor
  b.box('dark', '#0c0f13', [LIFT_HALF * 2, 0.006, LIFT_HALF * 2], [0, 0.004, 0]);
  for (const x of [-h, h])
    for (const z of [-h, h]) {
      b.box('paint', '#dba91b', [0.14, height, 0.14], [x, height / 2, z]);
      b.box('dark', '#20262e', [0.2, 0.05, 0.2], [x, 0.025, z]);
    }
  for (const [x, z] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const open = x === fx && z === fz;
    const across = x !== 0;
    for (const y of above ? [CAGE + 1.3, above - 0.1] : [CAGE + 1.3])
      b.box('paint', '#59636f', across ? [0.1, 0.18, h * 2] : [h * 2, 0.18, 0.1], [x * h, y, z * h]);
    if (open) continue;
    b.screen('#8f9aa6', h * 2, CAGE, [x * h, CAGE / 2, z * h], across ? 'x' : 'z');
    b.box('paint', '#dba91b', across ? [0.06, 0.08, h * 2] : [h * 2, 0.08, 0.06], [x * h, 1.1, z * h]);
    b.box('paint', '#59636f', across ? [0.06, 0.08, h * 2] : [h * 2, 0.08, 0.06], [x * h, CAGE, z * h]);
  }
  // hoist above, guide rails behind
  if (above === null) {
    b.body('#39424d', [1.5, 0.5, 0.9], [0, CAGE + 1.55, 0], 0.08, 'dark');
    b.motor(0, CAGE + 1.5, 0.6, 'x', 1);
  }
  for (const s of [-1, 1])
    b.box(
      'metal',
      '#aeb9c4',
      [0.08, height - 0.2, 0.08],
      [-fx * (h - 0.03) + fz * s * 0.9, (height - 0.2) / 2, -fz * (h - 0.03) + fx * s * 0.9],
    );
  // sign over the gate
  const sign: [number, number, number] = fx !== 0 ? [0.04, 0.34, 1.6] : [1.6, 0.34, 0.04];
  b.box('paint', '#16324a', sign, [fx * (h + 0.08), CAGE + 0.5, fz * (h + 0.08)]);
  b.box('glow', '#39b6d4', fx !== 0 ? [0.045, 0.05, 1.3] : [1.3, 0.05, 0.045], [
    fx * (h + 0.085),
    CAGE + 0.5,
    fz * (h + 0.085),
  ]);
  return b.build();
}

function platformParts(front: readonly [number, number]): Part[] {
  const b = new Builder();
  const s = LIFT_HALF * 2 - 0.06;
  // Its top is the floor: y = 0.
  b.box('metal', '#7d8894', [s, 0.1, s], [0, -0.042, 0]);
  b.box('dark', '#39424d', [s - 0.2, 0.16, s - 0.2], [0, -0.16, 0]);
  for (const k of [-1, 1]) {
    b.box('paint', '#dba91b', [s, 0.012, 0.1], [0, 0.01, k * (s / 2 - 0.06)]);
    b.box('paint', '#dba91b', [0.1, 0.012, s], [k * (s / 2 - 0.06), 0.01, 0]);
  }
  // hoist frame at the back
  const [fx, fz] = front;
  for (const k of [-1, 1])
    b.box(
      'paint',
      '#59636f',
      [0.12, 1.2, 0.12],
      [-fx * (LIFT_HALF - 0.12) + fz * k * 0.9, 0.6, -fz * (LIFT_HALF - 0.12) + fx * k * 0.9],
    );
  return b.build();
}

function gateParts(front: readonly [number, number]): Part[] {
  const b = new Builder();
  const h = LIFT_HALF;
  const at = front[0] !== 0;
  for (const y of [0.15, 0.6, 1.1])
    b.box('paint', '#c9302c', at ? [0.06, 0.08, h * 2] : [h * 2, 0.08, 0.06], [0, y, 0]);
  for (const i of range(6)) {
    const k = -h + ((i + 0.5) * h * 2) / 6;
    b.box('paint', '#eef2f5', [0.05, 0.95, 0.05], at ? [0, 0.62, k] : [k, 0.62, 0]);
  }
  return b.build();
}

const top = (d: LiftDef) => {
  const b = buildingById.get(d.buildingId)!;
  return b.floors.map((f) => floorHeightOf(f.id));
};

/** One goods lift. The platform carries the vehicle: their heights always agree. */
function Lift({ def }: { def: LiftDef }) {
  const front: [number, number] = useMemo(
    () => [Math.sign(Math.round(def.gate[0] - def.x)), Math.sign(Math.round(def.gate[1] - def.z))],
    [def],
  );
  const res = useMemo(
    () => ({
      lower: shaftParts(front, buildingById.get(def.buildingId)!.floorHeight - 0.4),
      shaft: shaftParts(front, null),
      platform: platformParts(front),
      gate: gateParts(front),
    }),
    [def, front],
  );
  useEffect(() => () => Object.values(res).forEach((l) => l.forEach((p) => p.geometry.dispose())), [res]);
  const b = buildingById.get(def.buildingId)!;
  const floorId = useStage((s) => (s.shown?.startsWith(def.buildingId) ? s.shown : null));
  const outside = useStage((s) => s.shown === null);
  const xray = useUi((s) => s.showFlow) && outside;
  const shown = floorId !== null || xray;
  const platform = useRef<THREE.Group>(null);
  const gates = useRef<(THREE.Group | null)[]>([]);
  const y = useRef(top(def)[0]!);
  const [wx, wz] = [b.position[0] + def.x, b.position[1] + def.z];

  useFrame((_, dt) => {
    const lift = (f: FlowLive | null) => f?.lifts.find((l) => l.buildingId === def.buildingId);
    const [was, is] = [lift(playback.shown), lift(playback.playing)];
    if (!was || !is || !platform.current || !shown) return;
    let rider = null;
    for (const m of motions.values())
      if (Math.abs(m.x - wx) < LIFT_HALF - 0.2 && Math.abs(m.z - wz) < LIFT_HALF - 0.2) rider = m;
    if (rider) y.current = rider.y;
    else {
      const gap = was.y + (is.y - was.y) * playback.progress - y.current;
      y.current += Math.sign(gap) * Math.min(Math.abs(gap), dt * 30);
    }
    platform.current.position.y = y.current;
    // Seen for as long as what it carries.
    platform.current.visible = !floorId || onFloor({ x: wx, y: y.current, z: wz }, floorId);
    gates.current.forEach((g, i) => {
      if (!g) return;
      // Raised while the platform is there.
      const open = Math.abs(y.current - top(def)[i]!) < 0.05 && playback.liftPhase(wx, wz) !== 'MOVING';
      const gap = (open ? GATE_LIFT : 0) - g.position.y;
      g.position.y += Math.sign(gap) * Math.min(Math.abs(gap), dt * 6);
    });
  });
  return (
    <group position={[wx, 0, wz]} visible={shown}>
      {b.floors.map((f, i) => (
        <group key={f.id} position={[0, top(def)[i]!, 0]} visible={!floorId || f.id === floorId}>
          <Parts parts={i < b.floors.length - 1 ? res.lower : res.shaft} />
          <group
            ref={(g) => {
              gates.current[i] = g;
            }}
            position={[front[0] * (LIFT_HALF + 0.1), 0, front[1] * (LIFT_HALF + 0.1)]}
          >
            <Parts parts={res.gate} />
          </group>
        </group>
      ))}
      <group ref={platform}>
        <Parts parts={res.platform} />
      </group>
    </group>
  );
}

export const Lifts = () => LIFTS.map((l) => <Lift key={l.buildingId} def={l} />);

export function Bays({ floorId }: { floorId: string }) {
  const parts = useMemo(() => bayParts(floorId), [floorId]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return <Parts parts={parts} shadows={false} />;
}
