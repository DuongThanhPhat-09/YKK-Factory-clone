import { type ThreeEvent, useThree } from '@react-three/fiber';
import { type MachineDef, STATUS_COLORS } from '@twin/shared';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { controllable, pausedNow, toggleMachine } from '../../sim/control';
import { useT } from '../../i18n';
import { statusOf, useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useFloorFrame } from '../floors/context';
import { Builder } from '../kit';
import { Label } from '../Label';
import { inOneDraw } from '../materials/solid';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { PICK } from '../pick';
import { controlOf, type ControlPlace, machineModel, type ModelType, variantOf } from './index';

/*
 * The red stop buttons on the machines' control panels. Each one pauses its own machine, and nothing else; pressed again,
 * it resumes it. Like a latching push button, the head goes all the way in while it is held down, and stays part of the
 * way in while the machine is paused; the ring around it lights amber, the colour of a pause. The status of the
 * machine is shown by the pilot lamp beside it and by its stack light.
 */

/** How far the head goes in, along its own axis, at the bottom of a press, and how fast it moves, per second. */
export const PRESS_DEPTH = 0.022;
const PRESS_RATE = 18;
/** Part of the way in that the head stays while latched. */
export const LATCH = 0.6;
/** A click too quick to see still takes the head to the bottom for this long. */
export const STROKE_S = 0.12;

/** Where the head of a button is to be: in while it is held or was just pressed, latched while its machine is paused. */
export const headDepth = (paused: boolean, pressing: boolean): number => (pressing ? 1 : paused ? LATCH : 0);
/** Brightness of the head: lit a little when the pointer is on it, darker while pressed in. */
export const headShade = (over: boolean, pressing: boolean): number => (pressing ? 0.82 : over ? 1.3 : 1);
/** Radius of the area that takes a click, much larger than the button itself. */
export const HIT_RADIUS = 0.16;

const head = inOneDraw(
  new Builder().cyl('plastic', '#cf2a20', 0.05, 0.032, [0, 0, 0.016], 'z', 22).build(),
)[0]!;
/** A box and post for a model without a panel of its own. */
const housing = inOneDraw(
  new Builder()
    .box('dark', '#2d343d', [0.24, 0.3, 0.1], [0, 0, -0.05])
    .box('paint', '#e3b21f', [0.12, 0.12, 0.01], [0, 0, 0.003])
    .box('metal', '#9aa5b1', [0.05, 1, 0.05], [0, -0.65, -0.06])
    .build(),
)[0]!;
const ringGeometry = new THREE.RingGeometry(0.051, 0.064, 28);
const lampGeometry = new THREE.CylinderGeometry(0.014, 0.016, 0.012, 14)
  .rotateX(Math.PI / 2)
  .translate(0, 0, 0.006);
const hitGeometry = new THREE.SphereGeometry(HIT_RADIUS, 10, 8).translate(0, 0, 0.04);
const lightMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

const RING = {
  off: new THREE.Color('#2a2f37'),
  hover: new THREE.Color('#fff4d6').multiplyScalar(1.15),
  paused: new THREE.Color(STATUS_COLORS.PAUSED).multiplyScalar(1.6),
  pausedHover: new THREE.Color(STATUS_COLORS.PAUSED).multiplyScalar(2.2),
};
const LAMP_AT = new THREE.Vector3(-0.085, 0, 0);

const m = new THREE.Matrix4();
const local = new THREE.Matrix4();
const c = new THREE.Color();

interface Item {
  def: MachineDef;
  place: ControlPlace;
}

/** Placement of the face the button sits on: the machine, then the panel. */
function faceOf(out: THREE.Matrix4, x: number, z: number, rotation: number, p: ControlPlace) {
  out.makeRotationY((-rotation * Math.PI) / 180).setPosition(x, 0, z);
  local.makeRotationY(p.facing).setPosition(...p.at);
  return out.multiply(local);
}

/** The stop buttons of the machines of one floor: five draw calls for all of them. */
export function MachineControls({ floorId, machines }: { floorId: string; machines: MachineDef[] }) {
  const items = useMemo(
    (): Item[] =>
      machines
        .filter((d) => d.type !== 'asrs' && controllable(d.id))
        .map((def) => ({ def, place: controlOf(machineModel(def.type as ModelType, variantOf(def))) })),
    [machines],
  );
  const placements = useLive((s) => s.placements);
  const here = useStage((s) => s.shown === floorId);
  const [hover, setHover] = useState<number | null>(null);
  const n = items.length;
  const boxes = items.filter((i) => i.place.box).length;

  const meshes = useMemo(() => {
    const make = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
      mesh.count = count;
      mesh.frustumCulled = false;
      mesh.raycast = noRaycast;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return mesh;
    };
    const heads = make(head.geometry, MATERIALS[head.surface], n);
    for (let i = 0; i < n; i++) heads.setColorAt(i, c.setScalar(1));
    const rings = make(ringGeometry, lightMaterial, n);
    const lamps = make(lampGeometry, lightMaterial, n);
    const box = make(housing.geometry, MATERIALS[housing.surface], boxes);
    const hits = new THREE.InstancedMesh(hitGeometry, hitMaterial, Math.max(1, n));
    hits.count = n;
    hits.userData['controls'] = items.map((i) => i.def.id);
    hits.userData['pick'] = PICK.control;
    for (const mesh of [rings, lamps]) for (let i = 0; i < n; i++) mesh.setColorAt(i, c.set('#000000'));
    heads.castShadow = box.castShadow = true;
    return { heads, rings, lamps, box, hits };
  }, [items, n, boxes]);
  useEffect(() => () => Object.values(meshes).forEach((x) => x.dispose()), [meshes]);

  /** Where each face is, and how far each head is pressed in. */
  const state = useRef({
    faces: [] as THREE.Matrix4[],
    press: [] as number[],
    shown: [] as string[],
    /** The button held down, and until when each was last pressed, in seconds of the clock below. */
    held: null as number | null,
    stroke: [] as number[],
    clock: 0,
  });
  useLayoutEffect(() => {
    const s = state.current;
    s.faces = items.map(({ def, place }) => {
      const p = placements[def.id] ?? def;
      return faceOf(new THREE.Matrix4(), p.x, p.z, p.rotation, place);
    });
    s.press = items.map((i) => headDepth(pausedNow(i.def.id), false));
    s.shown = items.map(() => '');
    s.stroke = items.map(() => 0);
    s.held = null;
    let k = 0;
    items.forEach((item, i) => {
      const face = s.faces[i]!;
      meshes.hits.setMatrixAt(i, face);
      meshes.rings.setMatrixAt(i, m.copy(face).multiply(local.makeTranslation(0, 0, 0.002)));
      meshes.lamps.setMatrixAt(
        i,
        m.copy(face).multiply(local.makeTranslation(LAMP_AT.x, LAMP_AT.y, LAMP_AT.z)),
      );
      if (item.place.box) meshes.box.setMatrixAt(k++, face);
    });
    for (const x of [meshes.hits, meshes.rings, meshes.lamps, meshes.box])
      x.instanceMatrix.needsUpdate = true;
    meshes.hits.computeBoundingSphere();
  }, [items, meshes, placements]);

  useEffect(() => {
    const up = () => (state.current.held = null);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);
  const hovered = useRef<number | null>(null);
  useEffect(() => {
    hovered.current = hover;
  }, [hover]);
  useFloorFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = state.current;
    s.clock += dt;
    let moved = false;
    let lit = false;
    for (let i = 0; i < n; i++) {
      const id = items[i]!.def.id;
      const paused = pausedNow(id);
      const status = statusOf(id);
      // It moves the way a button does: quickly, but not in one jump, and only along its own axis.
      const pressing = s.held === i || s.clock < s.stroke[i]!;
      const want = headDepth(paused, pressing);
      let p = s.press[i]!;
      if (p !== want || !s.shown[i]) {
        p = Math.abs(want - p) < 0.01 ? want : p + (want - p) * Math.min(1, dt * PRESS_RATE);
        s.press[i] = p;
        meshes.heads.setMatrixAt(
          i,
          m.copy(s.faces[i]!).multiply(local.makeTranslation(0, 0, 0.04 - p * PRESS_DEPTH)),
        );
        moved = true;
      }
      const over = hovered.current === i;
      const look = `${status}:${paused ? 1 : 0}:${over ? 1 : 0}:${pressing ? 1 : 0}`;
      if (look !== s.shown[i]) {
        s.shown[i] = look;
        meshes.heads.setColorAt(i, c.setScalar(headShade(over, pressing)));
        meshes.rings.setColorAt(
          i,
          paused ? (over ? RING.pausedHover : RING.paused) : over ? RING.hover : RING.off,
        );
        meshes.lamps.setColorAt(
          i,
          status === 'OFFLINE' ? c.set('#111317') : c.set(STATUS_COLORS[status]).multiplyScalar(1.4),
        );
        lit = true;
      }
    }
    if (moved) meshes.heads.instanceMatrix.needsUpdate = true;
    if (lit) {
      meshes.heads.instanceColor!.needsUpdate = true;
      meshes.rings.instanceColor!.needsUpdate = true;
      meshes.lamps.instanceColor!.needsUpdate = true;
    }
  });

  useEffect(() => {
    if (hover === null || !here) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover, here]);
  useEffect(() => {
    if (!here) setHover(null);
  }, [here]);

  const tip = hover !== null && here && items[hover] ? items[hover] : null;
  const tipAt = useMemo((): [number, number, number] | null => {
    if (!tip) return null;
    const face = state.current.faces[hover!];
    if (!face) return null;
    const v = new THREE.Vector3(0, 0.16, 0.05).applyMatrix4(face);
    return [v.x, v.y, v.z];
  }, [tip, hover]);

  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const which = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.instanceId === undefined ? null : e.instanceId;
  return (
    <>
      <primitive object={meshes.heads} />
      <primitive object={meshes.rings} />
      <primitive object={meshes.lamps} />
      {boxes > 0 && <primitive object={meshes.box} />}
      <primitive
        object={meshes.hits}
        raycast={here ? THREE.InstancedMesh.prototype.raycast : noRaycast}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHover(which(e));
        }}
        onPointerOut={() => {
          setHover(null);
          state.current.held = null;
        }}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          // Held down on the button, the pointer presses it: it does not select the machine or turn the camera.
          e.stopPropagation();
          if (e.button !== 0) return;
          state.current.held = which(e);
          holdCamera(controls);
        }}
        onPointerUp={() => {
          state.current.held = null;
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          const i = which(e);
          if (i === null || e.delta >= 6) return;
          const s = state.current;
          s.stroke[i] = s.clock + STROKE_S;
          toggleMachine(items[i]!.def.id);
        }}
        onDoubleClick={(e: ThreeEvent<MouseEvent>) => e.stopPropagation()}
      />
      {tip && tipAt && <ControlTip id={tip.def.id} at={tipAt} />}
    </>
  );
}

/**
 * Keeps the camera where it is while a button is held down, until the pointer is let go anywhere. The camera listens to
 * the canvas itself, after the scene has had the press, so it finds itself switched off and does not start turning.
 */
export function holdCamera(controls: { enabled: boolean } | null): void {
  if (!controls?.enabled) return;
  controls.enabled = false;
  window.addEventListener('pointerup', () => (controls.enabled = true), { once: true });
  window.addEventListener('pointercancel', () => (controls.enabled = true), { once: true });
}

/** "Pause Machine" or "Resume Machine", over the button the pointer is on. */
function ControlTip({ id, at }: { id: string; at: [number, number, number] }) {
  const t = useT();
  const paused = useLive((s) => s.live?.machines[id]?.status === 'PAUSED');
  return (
    <Label position={at} z={40} interactive={false}>
      <div
        role="tooltip"
        className="rounded-md border border-line bg-[rgba(9,15,26,.94)] px-2 py-1 text-[11px] font-medium whitespace-nowrap text-ink shadow-lg"
      >
        {t(paused ? 'Resume Machine' : 'Pause Machine')} <span className="text-ink-3">{id}</span>
      </div>
    </Label>
  );
}
