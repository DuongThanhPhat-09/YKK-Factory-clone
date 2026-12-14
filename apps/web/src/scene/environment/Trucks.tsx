import { useFrame } from '@react-three/fiber';
import {
  BAY_PALLETS,
  DOCK_SPOTS,
  type DockId,
  DOCKS,
  dockSpot,
  handlingAt,
  palletPath,
  TAIL_LIFT,
  TRUCK,
  TRUCK_BED,
  TRUCK_BAYS,
  type TruckLive,
  truckBayX,
  truckPose,
} from '@twin/shared';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DOCK_BED } from '../flow/where';
import { playback } from '../flow/FlowGoods';
import { Builder, type Part, range } from '../kit';
import { Parts } from '../Parts';

/** More than are ever on the site at once: two at every bay, one coming and one going. */
const MOST = 8;
const BOX = { top: 3.9, half: 1.3, front: -2.9 } as const;
const REAR = TRUCK.rear;
const HIGH = BOX.top - TRUCK_BED;

/** Cab, chassis and a box that is open at the back. The cab faces -z. */
export function truckParts(color: string): Part[] {
  const b = new Builder();
  const len = REAR - BOX.front;
  const mid = (REAR + BOX.front) / 2;
  const shell = '#e4e9ee';
  b.box('paint', '#aab3bb', [2.6, 0.12, len], [0, TRUCK_BED - 0.06, mid]);
  b.box('paint', shell, [2.6, 0.08, len], [0, BOX.top - 0.04, mid]);
  b.box('paint', shell, [2.6, HIGH, 0.08], [0, TRUCK_BED + HIGH / 2, BOX.front + 0.04]);
  for (const s of [-1, 1]) {
    b.box('paint', shell, [0.07, HIGH, len], [s * (BOX.half - 0.035), TRUCK_BED + HIGH / 2, mid]);
    b.box('paint', color, [0.02, 0.5, len], [s * (BOX.half + 0.005), 3.2, mid]);
    b.box('metal', '#8e99a6', [0.09, HIGH, 0.1], [s * (BOX.half - 0.04), TRUCK_BED + HIGH / 2, REAR + 0.01]);
    b.box('glow', '#b3261e', [0.3, 0.14, 0.04], [s * 1.05, 0.72, REAR + 0.02]);
    b.box('dark', '#20262e', [0.06, 0.45, 2.4], [s * 1.24, 0.72, -1.2]);
  }
  b.box('metal', '#8e99a6', [2.6, 0.14, 0.1], [0, BOX.top - 0.07, REAR + 0.01]);
  b.body(color, [2.5, 2.2, 2.3], [0, 1.9, -4.4], 0.2);
  b.box('dark', '#10151c', [2.3, 0.8, 0.1], [0, 2.4, -5.53]);
  b.box('dark', '#20262e', [2.2, 0.3, len + 2.4], [0, 0.78, mid - 1.2]);
  for (const z of [-4.4, 2.2, 3.4])
    for (const x of [-1.1, 1.1]) {
      b.cyl('dark', '#14181d', 0.47, 0.35, [x, 0.47, z], 'x', 18);
      b.cyl('metal', '#aeb9c4', 0.2, 0.37, [x, 0.47, z], 'x', 10);
    }
  for (const x of [-0.8, 0.8]) b.box('glow', '#ffeccb', [0.4, 0.18, 0.05], [x, 1.1, -5.56]);
  return b.build();
}

/** The shutter at the back, hanging from its top edge, one metre high: it is rolled up by its height. */
function shutterParts(): Part[] {
  const b = new Builder();
  b.box('paint', '#c9d1d9', [2.46, 1, 0.05], [0, -0.5, 0]);
  for (const i of range(9)) b.box('dark', '#8a949d', [2.46, 0.012, 0.056], [0, -0.1 - i * 0.1, 0]);
  return b.build();
}

/** The platform of the tail lift, hinged at its edge next to the truck. */
function liftParts(): Part[] {
  const b = new Builder();
  b.box('metal', '#9aa5b1', [2.46, 0.07, TAIL_LIFT.depth], [0, DOCK_BED - 0.035, TAIL_LIFT.depth / 2]);
  b.box('paint', '#dba91b', [2.46, 0.075, 0.1], [0, DOCK_BED - 0.035, TAIL_LIFT.depth - 0.05]);
  return b.build();
}

const COLORS = ['#2f7fd0', '#d0782f', '#1fa39a'];

/** Roller beds on which pallets stand at the docks, and the marks of the truck bays. */
export function dockParts(): Part[] {
  const b = new Builder();
  for (const dock of ['DOCK', 'RECV'] as const satisfies readonly DockId[])
    for (const bay of range(TRUCK_BAYS)) {
      const x = truckBayX(dock, bay);
      const first = bay * BAY_PALLETS;
      const zs = range(DOCK_SPOTS)
        .filter((i) => i >= first && i < first + BAY_PALLETS)
        .map((i) => dockSpot(i, dock)[1]);
      const z0 = Math.min(...zs) - 0.5;
      const z1 = DOCKS[dock][2] + TAIL_LIFT.at - TAIL_LIFT.depth / 2 - 0.02;
      const mid = (z0 + z1) / 2;
      for (const dx of [-1.24, 0, 1.24])
        b.box('paint', '#dba91b', [0.07, DOCK_BED, z1 - z0], [x + dx, DOCK_BED / 2, mid]);
      const n = Math.floor((z1 - z0) / 0.16);
      for (const i of range(n))
        for (const dx of [-0.62, 0.62])
          b.cyl('metal', '#aeb9c4', 0.05, 1.14, [x + dx, DOCK_BED - 0.052, z0 + 0.08 + i * 0.16], 'x', 8);
      for (const s of [-1, 1])
        b.box('paint', '#e3b21f', [0.12, 0.012, 9], [x + s * 1.75, 0.006, DOCKS[dock][2] + 7.4]);
    }
  return b.build();
}

interface Rig {
  root: THREE.Group;
  shutter: THREE.Group;
  lift: THREE.Group;
  /** How far the back is open, 0..1. */
  open: number;
  id: string;
}

/** The road trucks, where the simulation has them. */
export function Trucks() {
  const bodies = useMemo(() => COLORS.map(truckParts), []);
  const shutter = useMemo(shutterParts, []);
  const platform = useMemo(liftParts, []);
  const rigs = useRef<(Rig | null)[]>([]);

  useFrame((_, dt) => {
    const shown = playback.trucks();
    const free: Rig[] = [];
    const used = new Map<string, Rig>();
    for (const r of rigs.current) {
      if (!r) continue;
      if (shown.some((k) => k.id === r.id)) used.set(r.id, r);
      else free.push(r);
    }
    for (const r of free) r.root.visible = false;
    for (const k of shown) {
      let r = used.get(k.id);
      if (!r) {
        // A truck keeps its colour: the number in its name decides it.
        const tone = Number(k.id.slice(-4)) % COLORS.length;
        const i = free.findIndex((x) => rigs.current.indexOf(x) % COLORS.length === tone);
        r = free.splice(Math.max(0, i), 1)[0];
        if (!r) continue;
        r.id = k.id;
        r.open = standsOpen(k) ? 1 : 0;
      }
      r.root.visible = true;
      place(r, k, Math.min(dt, 0.1));
    }
  });

  return (
    <>
      {range(MOST).map((i) => (
        <group
          key={i}
          visible={false}
          ref={(root) => {
            rigs.current[i] = root
              ? {
                  root,
                  shutter: root.getObjectByName('shutter') as THREE.Group,
                  lift: root.getObjectByName('lift') as THREE.Group,
                  open: 0,
                  id: '',
                }
              : null;
          }}
        >
          <Parts parts={bodies[i % COLORS.length]!} />
          <group name="shutter" position={[0, BOX.top - 0.1, REAR - 0.04]}>
            <Parts parts={shutter} />
          </group>
          <group name="lift" position={[0, 0, REAR + 0.02]}>
            <Parts parts={platform} />
          </group>
        </group>
      ))}
    </>
  );
}

const standsOpen = (k: TruckLive) => k.phase === 'DOCKED' || k.phase === 'HANDLING';

function place(r: Rig, k: TruckLive, dt: number): void {
  const at = truckPose(k.dock, k.bay, k.phase, k.progress);
  r.root.position.set(at.x, 0, at.z);
  r.root.rotation.y = Math.atan2(-Math.cos(at.heading), -Math.sin(at.heading));
  const want = standsOpen(k) ? 1 : 0;
  r.open += Math.sign(want - r.open) * Math.min(Math.abs(want - r.open), dt * 1.6);
  // Down flat behind the truck while it is open, upright against its back when it drives.
  const down = r.open * r.open * (3 - 2 * r.open);
  r.lift.rotation.x = -(1 - down) * (Math.PI / 2);
  let up = 0;
  if (k.phase === 'HANDLING') {
    const now = handlingAt(k.dock, k.progress);
    up = palletPath(k.dock, k.bay, now.k, now.t).lift;
  }
  r.lift.position.y = up + (1 - down) * 0.75;
  r.shutter.scale.y = Math.max(0.02, (HIGH - 0.12) * (1 - down));
}
