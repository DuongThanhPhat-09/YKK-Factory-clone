import { useGLTF } from '@react-three/drei';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import {
  activityAt,
  floorOrigin,
  furnitureAt,
  PEOPLE,
  PERSON_BODY,
  type PersonDef,
  type PersonStep,
  smoothDistance,
  TABLE,
  YARD,
} from '@twin/shared';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useUi } from '../../store/ui';
import { withLod } from '../kit';
import { LOD } from '../machines/FloorMachines';
import { MATERIALS } from '../materials/surfaces';
import { Parts } from '../Parts';
import { degraded, nearer } from '../quality';
import { AssetPlayer, PERSON_ASSET, type PersonAsset } from './asset';
import { figureGeometry, lookOf, newSkeleton } from './figure';
import { boxParts, furnitureParts } from './furniture';
import { personNow } from './now';
import { BOX, type Figure, figureAt, newFigure, SECONDS } from './pose';

/** Distance from the camera beyond which the simple figure is drawn. */
const FAR_M = { LOW: 12, MEDIUM: 30, HIGH: 55 } as const;
/** People differ in height, but only so much that their hands still reach what they work at. */
const heightOf = (i: number) => 0.96 + ((i * 5) % 7) * 0.012;
const BOX_COLORS = ['#2f6db0', '#3c7457', '#b8632a'];

const hidden = new THREE.MeshBasicMaterial({ visible: false });
const reach = new THREE.CapsuleGeometry(0.42, 1.15, 2, 8);
const ringGeometry = new THREE.RingGeometry(0.4, 0.47, 40);
const ringMaterial = new THREE.MeshBasicMaterial({
  color: '#00d4ff',
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});

/** Where everybody is who is drawn. */
export const people = new Map<
  string,
  { floorId: string; x: number; y: number; z: number; heading: number }
>();

/** Somebody at work: the figure, the box they carry about, and what can be clicked. */
const Person = memo(function Person({ def, i }: { def: PersonDef; i: number }) {
  const selected = useUi((s) => s.personId === def.id);
  const root = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const figure = useRef<Figure>(null);
  figure.current ??= newFigure();
  const height = heightOf(i);
  const boxed = def.round.some((t) => t.do === 'PICK');

  const drawn = useMemo(() => {
    const look = lookOf(i);
    const { bones, skeleton } = newSkeleton();
    const meshes = [true, false].map((near) => {
      const geometry = figureGeometry(look, near);
      const mesh = new THREE.SkinnedMesh(geometry, MATERIALS.solid);
      mesh.boundingSphere = geometry.boundingSphere!;
      mesh.boundingBox = geometry.boundingBox!;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      return mesh;
    }) as [THREE.SkinnedMesh, THREE.SkinnedMesh];
    const body = new THREE.Group();
    body.add(...bones, ...meshes);
    for (const m of meshes) m.bind(skeleton, new THREE.Matrix4());
    return { body, bones, meshes, skeleton };
  }, [i]);
  useEffect(
    () => () => {
      drawn.meshes.forEach((m) => m.geometry.dispose());
      drawn.skeleton.dispose();
    },
    [drawn],
  );
  const tote = useMemo(() => (boxed ? boxParts(BOX_COLORS[i % BOX_COLORS.length]!) : null), [boxed, i]);
  useEffect(() => () => tote?.forEach((p) => p.geometry.dispose()), [tote]);
  // For looking at it from a test.
  useEffect(() => {
    if (!import.meta.env.DEV) return () => void people.delete(def.id);
    const all = ((window as unknown as { __twinPeople?: Record<number, THREE.Group | null> }).__twinPeople ??=
      {});
    all[i] = root.current;
    return () => {
      people.delete(def.id);
      delete all[i];
    };
  }, [i, def]);
  const last = useRef({ t: -1, step: null as PersonStep | null });

  useFrame(({ camera, clock }) => {
    const g = root.current;
    const now = personNow(i);
    if (!g) return;
    g.visible = now !== null;
    if (!now) return;
    const { step, t } = now;
    const f = figure.current!;
    // Nothing has changed, as when the simulation is paused.
    const same = last.current.t === t && last.current.step === step;
    const far =
      camera.position.distanceTo(g.position) > FAR_M[useUi.getState().quality] / nearer(degraded.level);
    drawn.meshes[0].visible = !far;
    drawn.meshes[1].visible = far;
    if (same && !PERSON_ASSET) return;
    // Seen small, every other picture will do.
    if (far && degraded.level >= 3 && Math.floor(clock.elapsedTime * 60 + i) % 2 === 0) return;
    last.current = { t, step };
    figureAt(step, t, i, f);
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.heading;
    people.set(def.id, { floorId: def.floorId, x: f.x, y: f.y, z: f.z, heading: f.heading });
    drawn.bones.forEach((b, k) => {
      b.position.copy(f.position[k]!);
      b.quaternion.copy(f.rotation[k]!);
    });
    const b = box.current;
    if (!b) return;
    if (f.held) {
      const [c, s] = [Math.cos(f.heading), Math.sin(f.heading)];
      const { x, y, z } = f.box;
      b.position.set(f.x + (x * c - z * s) * height, f.y + y * height, f.z + (x * s + z * c) * height);
      b.rotation.y = -f.heading;
    } else {
      const on = step.kind === 'rest' && step.do === 'PLACE' ? step.spot : step.box!;
      const at = furnitureAt(def.floorId, on)!;
      const [ox, oy, oz] = floorOrigin(def.floorId);
      b.position.set(
        ox + at.x,
        oy + (def.floorId === YARD ? f.y : 0) + TABLE.height + BOX.height / 2,
        oz + at.z,
      );
      b.rotation.y = -at.heading;
    }
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    useUi.getState().selectPerson(def.id);
  };
  return (
    <>
      <group ref={root}>
        <group scale={height}>
          {PERSON_ASSET ? <AssetFigure asset={PERSON_ASSET} i={i} /> : <primitive object={drawn.body} />}
        </group>
        {selected && (
          <mesh
            geometry={ringGeometry}
            material={ringMaterial}
            rotation-x={-Math.PI / 2}
            position={[0, 0.03, 0]}
            raycast={() => null}
          />
        )}
        <mesh
          geometry={reach}
          material={hidden}
          position={[0, 0.95, 0]}
          onClick={pick}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => (document.body.style.cursor = '')}
        />
      </group>
      {tote && (
        <group ref={box}>
          <Parts parts={tote} />
        </group>
      )}
    </>
  );
});

/** A figure from a file (see asset.ts). */
function AssetFigure({ asset, i }: { asset: PersonAsset; i: number }) {
  const { scene, animations } = useGLTF(asset.url);
  const copy = useMemo(() => cloneRigged(scene), [scene]);
  const player = useMemo(() => new AssetPlayer(copy, animations, asset), [copy, animations, asset]);
  useEffect(() => () => player.dispose(), [player]);
  useFrame((_, dt) => {
    const now = personNow(i);
    if (!now) return;
    const { step, t } = now;
    const { activity, note } = activityAt(step, t);
    const drives = step.kind === 'drive';
    const walked = drives ? smoothDistance(step.knots, t, PERSON_BODY.ramp) : 0;
    player.show(activity, (t - step.t0) * SECONDS, walked, drives && !note, dt);
  });
  return <primitive object={copy} rotation-y={Math.PI / 2 + (asset.turn ?? 0)} scale={asset.scale ?? 1} />;
}

function Furniture({ floorId }: { floorId: string }) {
  const quality = useUi((s) => s.quality);
  const parts = useMemo(() => withLod(LOD[quality], () => furnitureParts(floorId)), [floorId, quality]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return (
    <group position={floorOrigin(floorId)}>
      <Parts parts={parts} />
    </group>
  );
}

/** Everybody on the open floor, and those out at the docks. */
export function People() {
  const floorId = useUi((s) => (s.entered ? s.floorId : null));
  const floors = floorId ? [YARD, floorId] : [YARD];
  return (
    <>
      {floors.map((f) => (
        <Furniture key={f} floorId={f} />
      ))}
      {PEOPLE.map((def, i) => floors.includes(def.floorId) && <Person key={def.id} def={def} i={i} />)}
    </>
  );
}
