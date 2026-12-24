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
  spotAt,
  WALKS,
  TABLE,
  YARD,
} from '@twin/shared';
import { memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useT } from '../../i18n';
import { useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { withLod } from '../kit';
import { Label } from '../Label';
import { FloorContext, useFloorQuality } from '../floors/context';
import { LOD } from '../floors/keeper';
import { MATERIALS } from '../materials/surfaces';
import { Parts } from '../Parts';
import { degraded, nearer } from '../quality';
import { packingAtRest } from './acts';
import { anchorAt } from './anchors';
import { produces, Supply } from './supply';
import { AssetPlayer, PERSON_ASSET, type PersonAsset } from './asset';
import { figureGeometry, lookOf, newSkeleton, releaseFigure, takeFigure } from './figure';
import { bagParts, boxParts, cartonParts, furnitureParts } from './furniture';
import { PICK, pickRank, yields } from '../pick';
import { type Now, personNow } from './now';
import { type Around, BOX, type Figure, figureAt, newFigure, SECONDS } from './pose';

/** Distance from the camera beyond which the simple figure is drawn. */
const FAR_M = { LOW: 12, MEDIUM: 30, HIGH: 55 } as const;
/** Beyond this, as a multiple of it, figures are moved in every other picture only. They are some twenty pixels high. */
const TINY = 2.6;
/** Share of a distance by which somebody has to come closer again, so that nobody flickers between the two. */
const BAND = 0.1;
/** People differ in height, but only so much that their hands still reach what they work at. */
const heightOf = (i: number) => 0.96 + ((i * 5) % 7) * 0.012;
const BOX_COLORS = ['#2f6db0', '#3c7457', '#b8632a'];

const hidden = new THREE.MeshBasicMaterial({ visible: false });
const reach = new THREE.CapsuleGeometry(0.42, 1.15, 2, 8);
const WORKER_PICK = pickRank(PICK.person);
const ringGeometry = new THREE.RingGeometry(0.4, 0.47, 40);
const ringMaterial = new THREE.MeshBasicMaterial({
  color: '#00d4ff',
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});
/**
 * Over the head of the one selected: drawn over everything, so that somebody chosen from a list is found even behind a
 * machine. A point down, as a pin on a map.
 */
const MARKER_Y = 2.25;
const markerGeometry = new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI);
const markerMaterial = new THREE.MeshBasicMaterial({
  color: '#00d4ff',
  transparent: true,
  opacity: 0.95,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});

const markerAt = new THREE.Vector3();
/** The marker keeps about the same size on screen from afar, where it is needed most. */
function Marker() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m) return;
    m.getWorldPosition(markerAt);
    m.scale.setScalar(Math.max(1, camera.position.distanceTo(markerAt) / 10));
    m.position.y = MARKER_Y + (m.scale.y - 1) * 0.17;
  });
  return (
    <mesh
      ref={ref}
      geometry={markerGeometry}
      material={markerMaterial}
      position={[0, MARKER_Y, 0]}
      renderOrder={20}
      raycast={() => null}
    />
  );
}

/**
 * Within this distance on HIGH, somebody is drawn with the finest figure: rounder at close range, on the same
 * seventeen bones and poses. Only the few close to the camera, and each made when first needed, one per picture at
 * most (6 ms each). With `?worker=fine`, everybody close by has it at any quality, to measure what it costs.
 */
export const FINE_M = 9;
const fineAsked = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('worker') === 'fine';
/** The picture in which a fine figure was last made. */
let fineMade = -1;

const AT_REST = newFigure();
packingAtRest(AT_REST);

/** What is hidden cannot be pointed at. */
function catchesPointer(this: THREE.Mesh, ray: THREE.Raycaster, hits: THREE.Intersection[]): void {
  if (this.parent?.visible) THREE.Mesh.prototype.raycast.call(this, ray, hits);
}

const frustum = new THREE.Frustum();
const seen = new THREE.Matrix4();
const around = new THREE.Sphere(new THREE.Vector3(), 1.6);
/** Pictures drawn so far, and when the last one was. */
let pictures = 0;
let looked = -1;
/** Whether somebody is in the picture, or only just outside it. */
function inView(camera: THREE.Camera, x: number, y: number, z: number): boolean {
  // Once a picture, for everybody.
  if (looked !== pictures) {
    looked = pictures;
    frustum.setFromProjectionMatrix(
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
  }
  around.center.set(x, y + 1, z);
  return frustum.intersectsSphere(around);
}

/** Where everybody is who is drawn. */
export const people = new Map<
  string,
  { floorId: string; x: number; y: number; z: number; heading: number }
>();

/** Somebody at work: the figure, the box they carry about, and what can be clicked. */
const Person = memo(function Person({ def, i }: { def: PersonDef; i: number }) {
  const t = useT();
  const floor = useContext(FloorContext);
  const selected = useUi((s) => s.personId === def.id);
  const [hovered, setHovered] = useState(false);
  const root = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const figure = useRef<Figure>(null);
  const fine = useRef<THREE.BufferGeometry | null>(null);
  figure.current ??= newFigure();
  const height = heightOf(i);
  const boxed = def.round.some((t) => t.do === 'PICK');
  const packs = def.round.find((t) => t.do === 'PACK')?.spot;
  const carton = useRef<THREE.Group>(null);
  const bag = useRef<THREE.Group>(null);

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
    return { body, bones, meshes, skeleton, near: meshes[0].geometry };
  }, [i]);
  useEffect(() => {
    drawn.meshes.forEach((m) => takeFigure(m.geometry));
    return () => {
      releaseFigure(drawn.near);
      releaseFigure(drawn.meshes[1].geometry);
      drawn.meshes[0].geometry = drawn.near;
      if (fine.current) releaseFigure(fine.current);
      fine.current = null;
      drawn.skeleton.dispose();
    };
  }, [drawn]);
  const tote = useMemo(() => (boxed ? boxParts(BOX_COLORS[i % BOX_COLORS.length]!) : null), [boxed, i]);
  useEffect(() => () => tote?.forEach((p) => p.geometry.dispose()), [tote]);
  const packed = useMemo(() => (packs ? { carton: cartonParts(), bag: bagParts() } : null), [packs]);
  // A packing table fed by a machine has products only while that machine makes them.
  const supply = useMemo(() => {
    const from = packs ? WALKS[def.floorId]?.spots[packs]?.from : undefined;
    return from ? new Supply(() => produces(from)) : null;
  }, [def.floorId, packs]);
  useEffect(
    () => () => {
      for (const p of packed ? [...packed.carton, ...packed.bag] : []) p.geometry.dispose();
    },
    [packed],
  );
  // For looking at it from a test.
  useEffect(() => {
    if (!import.meta.env.DEV) return () => void people.delete(def.id);
    const all = ((window as unknown as { __twinPeople?: Record<number, THREE.Group | null> }).__twinPeople ??=
      {});
    const mine = root.current;
    all[i] = mine;
    return () => {
      people.delete(def.id);
      // A floor built again (at another quality) has its people there before the old ones are gone.
      if (all[i] === mine) delete all[i];
    };
  }, [i, def]);
  const last = useRef({ t: -1, step: null as PersonStep | null, far: true, fine: false, asleep: false });
  const now = useRef({} as Now);
  const beside = useRef<Around>({});

  useFrame(({ camera }) => {
    const g = root.current;
    if (!g) return;
    // Those on floors that are not open carry on unseen.
    const here = floor === null || (floor.on && useStage.getState().shown === floor.floorId);
    const at = here ? personNow(i, now.current) : null;
    g.visible = at !== null;
    const was = last.current;
    if (!at) {
      if (people.delete(def.id)) was.t = -1;
      return;
    }
    const { step, t } = at;
    const f = figure.current!;
    // Nothing has changed, as when the simulation is paused.
    const same = was.t === t && was.step === step;
    const limit = FAR_M[useUi.getState().drawnQuality] / nearer(degraded.level);
    const away = camera.position.distanceTo(g.position);
    if (was.far ? away < limit * (1 - BAND) : away > limit) was.far = !was.far;
    drawn.meshes[0].visible = !was.far;
    drawn.meshes[1].visible = was.far;
    const closest = useUi.getState().drawnQuality === 'HIGH' && away < FINE_M * (was.fine ? 1 : 1 - BAND);
    was.fine = !was.far && (closest || fineAsked());
    if (was.fine && !fine.current && fineMade !== pictures) {
      fineMade = pictures;
      fine.current = figureGeometry(lookOf(i), true, true);
      takeFigure(fine.current);
    }
    const shape = was.fine && fine.current ? fine.current : drawn.near;
    if (drawn.meshes[0].geometry !== shape) {
      drawn.meshes[0].geometry = shape;
      drawn.meshes[0].boundingSphere = shape.boundingSphere!;
      drawn.meshes[0].boundingBox = shape.boundingBox!;
    }
    if (same && !was.asleep && !PERSON_ASSET) return;
    const fresh = was.t < 0 || was.step !== step;
    // Nobody sees those outside the picture move, nor every step of those who are tiny in it. They are never far from
    // where they were, so this cannot be noticed when they come into view.
    was.asleep = !fresh && !PERSON_ASSET && !inView(camera, g.position.x, g.position.y, g.position.z);
    if (was.asleep && Math.floor(t * 64 + i) === Math.floor(was.t * 64 + i)) return;
    if (!fresh && (away > limit * TINY || (was.far && degraded.level >= 3)) && (pictures + i) % 2 === 0)
      return;
    was.t = t;
    was.step = step;
    const { current: near } = beside;
    near.prev = at.prev;
    near.next = at.next;
    near.anchor =
      step.kind === 'rest' ? anchorAt(def.floorId, step.spot, useLive.getState().placements) : null;
    if (supply) near.supplied = supply.has;
    figureAt(step, t, i, f, near);
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.heading;
    let place = people.get(def.id);
    if (!place) people.set(def.id, (place = { floorId: def.floorId, x: 0, y: 0, z: 0, heading: 0 }));
    place.x = f.x;
    place.y = f.y;
    place.z = f.z;
    place.heading = f.heading;
    for (let k = 0; k < drawn.bones.length; k++) {
      const b = drawn.bones[k]!;
      b.position.copy(f.position[k]!);
      b.quaternion.copy(f.rotation[k]!);
    }
    if (packs && carton.current && bag.current) {
      // The table stays where it is when somebody is elsewhere.
      const working = step.kind === 'rest' && step.spot === packs;
      if (working || fresh) {
        const { at: spot, heading } = spotAt(def.floorId, packs);
        const [c, s] = [Math.cos(heading), Math.sin(heading)];
        for (const [o, p] of [
          [carton.current, working ? f.carton : AT_REST.carton],
          [bag.current, working ? f.bag : AT_REST.bag],
        ] as const) {
          o.position.set(spot[0] + p.x * c - p.z * s, spot[1] + p.y, spot[2] + p.x * s + p.z * c);
          o.rotation.set(0, -heading, working && o === bag.current ? f.bagTilt : 0);
        }
        bag.current.visible = working && f.bagShown;
      }
    }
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
    if (e.delta > 6 || yields(e, PICK.person)) return;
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
        {selected && <Marker />}
        {hovered && !selected && (
          <Label position={[0, 2.05, 0]} z={40} interactive={false}>
            <div
              role="tooltip"
              className="rounded-md border border-line bg-[rgba(9,15,26,.94)] px-2 py-1 text-[11px] font-medium whitespace-nowrap text-ink shadow-lg"
            >
              {t('Worker {id}', { id: def.id })}
            </div>
          </Label>
        )}
        <mesh
          geometry={reach}
          material={hidden}
          position={[0, 0.95, 0]}
          raycast={catchesPointer}
          userData={WORKER_PICK}
          onClick={pick}
          onPointerMove={(e) => {
            const other = yields(e, PICK.person);
            if (!other) e.stopPropagation();
            if (other === hovered) {
              setHovered(!other);
              document.body.style.cursor = other ? '' : 'pointer';
            }
          }}
          onPointerOut={() => {
            setHovered(false);
            document.body.style.cursor = '';
          }}
        />
      </group>
      {packed && (
        <>
          <group ref={carton}>
            <Parts parts={packed.carton} />
          </group>
          <group ref={bag}>
            <Parts parts={packed.bag} />
          </group>
        </>
      )}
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
  const quality = useFloorQuality();
  const parts = useMemo(() => withLod(LOD[quality], () => furnitureParts(floorId)), [floorId, quality]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return (
    <group position={floorOrigin(floorId)}>
      <Parts parts={parts} />
    </group>
  );
}

/** Everybody who works on one floor, or out at the docks. */
export function People({ floorId }: { floorId: string }) {
  // Out at the docks is always there, so one of them counts for all.
  useFrame(() => {
    if (floorId === YARD) pictures++;
  }, -1);
  return (
    <>
      <Furniture floorId={floorId} />
      {PEOPLE.map((def, i) => def.floorId === floorId && <Person key={def.id} def={def} i={i} />)}
    </>
  );
}
