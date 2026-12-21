import { useFrame } from '@react-three/fiber';
import { crossingKerbs, floorOrigin, type Rect, VEHICLES, WALKS } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simRunning } from '../../store/live';
import { useStage } from '../../store/stage';
import { useFloorFrame } from '../floors/context';
import { motions, playback } from '../flow/FlowGoods';
import { Builder, range } from '../kit';
import { inOneDraw } from '../materials/solid';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { people } from '../people/People';
import { degraded, still } from '../quality';

const o = new THREE.Object3D();

// ------------------------------------------------------------------ fans

/** How far the blades of a fan in the roof reach. */
export const CEILING_FAN = 1.9;

/** Blades around the origin, turning about z, on short arms from a hub of radius `hub`. */
export function bladesOf(
  radius: number,
  blades: number,
  width: number,
  pitch: number,
  hub: number,
): THREE.BufferGeometry {
  const b = new Builder();
  const from = hub + 0.08;
  for (const k of range(blades)) {
    const a = (k * 2 * Math.PI) / blades;
    const at = (r: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, 0];
    // Each blade leans about its own length: first the lean, then the turn to its place.
    const e = new THREE.Euler(pitch, 0, a, 'ZYX').reorder('XYZ');
    b.box('dark', '#4b545d', [from, 0.05, 0.016], at(hub + (from - hub) / 2), [e.x, e.y, e.z]);
    b.box('paint', '#c3cbd3', [radius - from, width, 0.024], at((radius + from) / 2), [e.x, e.y, e.z]);
  }
  b.cyl('dark', '#39424d', hub, 0.09, [0, 0, 0], 'z', 18);
  return inOneDraw(b.build())[0]!.geometry;
}
let wallBlades: THREE.BufferGeometry | null = null;
let ceilingBlades: THREE.BufferGeometry | null = null;

/** Fans that turn while the simulation runs. Those that lie flat blow down from the roof. */
export function Fans({
  at,
  flat = false,
}: {
  at: readonly (readonly [number, number, number])[];
  flat?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const angle = useRef(0);
  const speed = useRef(0);
  const drawn = useRef(-1);
  const geometry = flat
    ? (ceilingBlades ??= bladesOf(CEILING_FAN, 5, 0.2, 0.2, 0.15))
    : (wallBlades ??= bladesOf(0.46, 5, 0.15, 0.5, 0.08));
  useFloorFrame((_, raw) => {
    const mesh = ref.current;
    // Standing still to spare the graphics card, they still have to be put in their places once.
    if (!mesh || (still(degraded.level) && drawn.current >= 0)) return;
    const dt = Math.min(raw, 0.1);
    // They take a moment to get going, and to stop.
    speed.current += ((simRunning() ? 1 : 0) - speed.current) * Math.min(1, dt * 1.5);
    if (speed.current < 0.002 && drawn.current === angle.current) return;
    angle.current += speed.current * dt * (flat ? 2.6 : 9);
    drawn.current = angle.current;
    at.forEach(([x, y, z], i) => {
      o.position.set(x, y, z);
      o.rotation.set(flat ? Math.PI / 2 : 0, 0, angle.current * (i % 2 ? 1.06 : 1) + i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (at.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, MATERIALS.solid, at.length]}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}

// ------------------------------------------------------------------ crossings

const QUIET = new THREE.Color('#3a4652');
const CALM = new THREE.Color('#e8eef4');
const ALERT = new THREE.Color('#ffae1f');
const studGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const studMaterial = new THREE.MeshBasicMaterial({
  toneMapped: false,
  polygonOffset: true,
  polygonOffsetFactor: -3,
});
const within = (r: Rect, x: number, z: number, m: number) =>
  x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

/** Lights in the floor on either side of a crossing. They flash while somebody is on it, or about to be. */
export function CrossingLights({ floorId }: { floorId: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const kerbs = useMemo(() => crossingKerbs(floorId), [floorId]);
  const crossings = WALKS[floorId]?.crossings ?? [];
  const [ox, , oz] = floorOrigin(floorId);
  const shown = useRef<string>('');
  useEffect(() => {
    kerbs.forEach((k, i) => {
      o.position.set(k.x, 0.014, k.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(k.alongX ? 0.09 : 2 * k.half, 1, k.alongX ? 2 * k.half : 0.09);
      o.updateMatrix();
      o.scale.set(1, 1, 1);
      ref.current!.setMatrixAt(i, o.matrix);
      ref.current!.setColorAt(i, QUIET);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    shown.current = '';
  }, [kerbs]);
  useFloorFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const busy = crossings.map((r) =>
      [...people.values()].some((p) => p.floorId === floorId && within(r, p.x - ox, p.z - oz, 0.75)),
    );
    const flash = playback.time * 60 * 0.45 - Math.floor(playback.time * 60 * 0.45) < 0.5;
    const key = busy.map((b) => (b ? (flash ? 2 : 1) : 0)).join('');
    if (key === shown.current) return;
    shown.current = key;
    kerbs.forEach((k, i) => mesh.setColorAt(i, busy[k.crossing] ? (flash ? ALERT : QUIET) : CALM));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  if (kerbs.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[studGeometry, studMaterial, kerbs.length]}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}

// ------------------------------------------------------------------ contact shadows

const blobGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  vertexShader: `varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec2 p; void main(){ vec2 q = max(abs(p) - .45, 0.) / .55; float d = min(1., length(q)); gl_FragColor = vec4(0., 0., 0., .46 * (1. - d) * (1. - d)); }`,
});
const MOST = 80;

/**
 * Soft dark spots under people and vehicles, where light does not get. The shadows of lamps and sun alone leave them
 * looking as if they hovered; without shadows, at low quality, this is all there is.
 */
export function Contacts() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const { shown } = useStage.getState();
    const height = shown ? floorOrigin(shown)[1] : null;
    let n = 0;
    const put = (x: number, y: number, z: number, heading: number, l: number, w: number) => {
      // Out of doors, or on the open floor.
      if (n >= MOST || (y > 0.2 && (height === null || Math.abs(y - height) > 0.3))) return;
      o.position.set(x, y + 0.016, z);
      o.rotation.set(0, -heading, 0);
      o.scale.set(l, 1, w);
      o.updateMatrix();
      mesh.setMatrixAt(n++, o.matrix);
    };
    for (const v of playback.shown?.vehicles ?? []) {
      const m = motions.get(v.id);
      const [l, w] = VEHICLES[v.type].size;
      if (m) put(m.x, m.y, m.z, m.heading, l + 0.5, w + 0.45);
    }
    for (const p of people.values()) put(p.x, p.y, p.z, p.heading, 0.85, 0.75);
    o.scale.set(1, 1, 1);
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[blobGeometry, blobMaterial, MOST]}
      frustumCulled={false}
      raycast={noRaycast}
      renderOrder={-1}
    />
  );
}
