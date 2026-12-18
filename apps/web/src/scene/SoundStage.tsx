import { useFrame } from '@react-three/fiber';
import {
  BUILDINGS,
  buildingById,
  type BuildingId,
  DOORS,
  machineById,
  MACHINES,
  truckPose,
  WAREHOUSES,
} from '@twin/shared';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Source } from '../audio/mix';
import { Player } from '../audio/player';
import { SOUND_OF, type SoundId } from '../audio/synth';
import { pausedNow } from '../sim/control';
import { useAudio } from '../store/audio';
import { processing, simRunning, statusOf, useLive } from '../store/live';
import { useStage } from '../store/stage';
import { floorY } from './camera/views';
import { motions, playback } from './flow/FlowGoods';
import { STOPPED } from './machines/drive';

const GAIN: Partial<Record<SoundId, number>> = { press: 0.85, loom: 0.6, blower: 0.5, pump: 0.6 };
const YARD_GAIN = 0.4;

/** Metres each vehicle had driven when last asked, to know which of them move. */
export type Odometers = Map<string, number>;

/**
 * What makes a noise at this moment, where it is drawn: only what is really at work in the simulation. Of a closed
 * building only the ventilation on its roof is heard, and indoors little of what goes on in the yard.
 */
export function soundsNow(driven: Odometers): Source[] {
  const { shown: floorId } = useStage.getState();
  const entered = (floorId?.slice(0, 2) ?? null) as BuildingId | null;
  const out: Source[] = [];
  const put = (id: string, sound: SoundId, x: number, y: number, z: number, gain: number) =>
    out.push({ id, sound, x, y, z, gain });

  for (const b of BUILDINGS)
    if (b.id !== entered)
      put(
        `roof-${b.id}`,
        'blower',
        b.position[0],
        b.floors.length * b.floorHeight + 1,
        b.position[1],
        entered ? 0.15 : 0.5,
      );

  const ground = entered && floorId ? floorY(entered, floorId) : null;
  const hall = entered ? buildingById.get(entered)! : null;
  /** In the open building, or right outside it. */
  const around = (x: number, z: number) =>
    !hall ||
    (Math.abs(x - hall.position[0]) < hall.width / 2 + 8 &&
      Math.abs(z - hall.position[1]) < hall.depth / 2 + 8);
  if (entered && floorId && ground !== null) {
    const [bx, bz] = buildingById.get(entered)!.position;
    const { placements, live } = useLive.getState();
    for (const m of MACHINES) {
      if (m.floorId !== floorId || m.type === 'asrs') continue;
      // A paused machine is quiet from the moment its button is pressed.
      if (!processing(m.id) || STOPPED.has(statusOf(m.id)) || pausedNow(m.id)) continue;
      const p = placements[m.id] ?? m;
      const sound = SOUND_OF[m.type];
      put(m.id, sound, bx + p.x, ground + 1.2, bz + p.z, GAIN[sound] ?? 0.45);
    }
    for (const w of WAREHOUSES) {
      const m = machineById.get(w.machineId)!;
      if (m.floorId === floorId && live?.warehouses.find((x) => x.id === w.id)?.crane.busy)
        put(m.id, 'crane', bx + m.x, ground + 2.5, bz + m.z, 0.6);
    }
  }

  for (const v of playback.shown?.vehicles ?? []) {
    const m = motions.get(v.id);
    if (!m) continue;
    const moved = Math.abs(m.odo - (driven.get(v.id) ?? m.odo)) > 0.02;
    driven.set(v.id, m.odo);
    if (!moved) continue;
    const here = ground === null ? m.y < 0.2 : Math.abs(m.y - ground) < 1.5 && around(m.x, m.z);
    if (here) put(v.id, 'vehicle', m.x, m.y + 0.4, m.z, v.type === 'CART' ? 0.3 : 0.42);
  }

  // The yard is on the ground: upstairs none of it is heard.
  const yard = ground === null ? 1 : ground < 1 ? YARD_GAIN : 0;
  if (yard === 0) return out;
  for (const k of playback.trucks()) {
    if (k.phase !== 'ARRIVING' && k.phase !== 'LEAVING') continue;
    const at = truckPose(k.dock, k.bay, k.phase, k.progress);
    put(k.id, 'truck', at.x, 1, at.z, 0.9 * yard);
  }
  DOORS.forEach((d, i) => {
    const state = playback.doorState(i);
    if (state !== 'OPENING' && state !== 'CLOSING') return;
    put(d.id, 'door', d.x, 2.5, d.z, 0.55 * (d.buildingId === entered ? 1 : yard));
  });
  return out;
}

/** Machines on the floor shown that an operator has paused: they run down rather than fade. */
export function pausedHere(): Set<string> {
  const { shown } = useStage.getState();
  const out = new Set<string>();
  if (shown) for (const m of MACHINES) if (m.floorId === shown && pausedNow(m.id)) out.add(m.id);
  return out;
}

/** Seconds between two looks at what makes a noise. */
const EVERY_S = 0.25;
const look = new THREE.Vector3();

/** Sound of the factory around the camera. Nothing is made, or calculated, until it is switched on. */
export function SoundStage() {
  const on = useAudio((s) => s.on);
  const volume = useAudio((s) => s.volume);
  const running = useLive((s) => s.connection === 'open' && (s.live?.running ?? false));
  const player = useRef<Player | null>(null);
  const driven = useRef<Odometers>(new Map());
  const due = useRef(0);

  useEffect(() => {
    if (on && !player.current) {
      try {
        player.current = new Player();
      } catch {
        // No sound card, or a browser without sound.
        useAudio.setState({ on: false });
        return;
      }
      if (import.meta.env.DEV) Object.assign(window, { __twinSound: player.current });
    }
    const apply = () => player.current?.set(volume, on && running && !document.hidden);
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, [on, volume, running]);
  useEffect(
    () => () => {
      player.current?.close();
      player.current = null;
    },
    [],
  );

  useFrame(({ camera }, dt) => {
    due.current -= dt;
    if (!on || !player.current || due.current > 0 || !simRunning()) return;
    due.current = EVERY_S;
    camera.getWorldDirection(look);
    player.current.update({
      sources: soundsNow(driven.current),
      stopped: pausedHere(),
      ear: camera.position,
      look,
      inside: useStage.getState().shown ? 1 : 0,
    });
  });
  return null;
}
