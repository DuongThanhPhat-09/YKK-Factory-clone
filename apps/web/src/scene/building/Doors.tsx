import { type ThreeEvent, useFrame } from '@react-three/fiber';
import {
  DOOR_JAMB,
  DOOR_ROTATION,
  DOOR_SENSE_M,
  DOOR_WIDTH,
  type DoorDef,
  type DoorState,
  doorTravel,
  DOORS,
  FLOOR_Y,
  RAMP_LENGTH,
  SLIDE_LEAF,
  SLIDE_TRAVEL,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useUi } from '../../store/ui';
import { useDebug } from '../debug/store';
import { playback } from '../flow/FlowGoods';
import { Builder, type Part, range } from '../kit';
import { castsShadow, MATERIALS } from '../materials/surfaces';
import { noRaycast, Parts } from '../Parts';
import {
  drumAt,
  rollingHousing,
  FACE,
  rollingSlat,
  SECTIONS,
  sectionalPoses,
  SLAT,
  slatsOf,
  slidingLeafAt,
  TRACK_R,
  trackAt,
  trackLength,
} from './doorMotion';

/**
 * Automatic doors. How far each is open comes from the server, for the moment the vehicles are shown at, so a door is
 * always open before a vehicle drives through it. Conceptual designs: a bi-parting sliding door, a rolling shutter
 * and a sectional loading door.
 *
 * Each door is built in its own frame (see DOOR_ROTATION): origin in the middle of the doorway on the floor, x out of
 * the building, y up, z along the wall. The wall has a real hole there (see walls), framed by the jambs and lintel.
 * The leaves run in the plane FACE just inside the wall, in front of nothing: never through the frame or the wall.
 *
 *   DoorRoot          placed and turned once, never moved
 *     StaticFrame     jambs, lintel, threshold   } merged for all doors (Frames)
 *     GuideRails      rails, guides, tracks      }
 *     MotorHousing    drive, drum housing        }
 *     SafetySensors   photo eyes, radars, lines  }
 *     MovingPanels    leaves, slats or sections, moved by their travel only
 *     StatusIndicators beacons, lit by the state from the server
 */
const W = DOOR_WIDTH;
/** Jambs and lintel stand in front of the leaves, from just outside the leaf plane to outside the wall. */
const FRAME_IN = FACE + 0.06;
const FRAME_OUT = 0.26;

const LIGHT: Record<DoorState, { color: string; blink: boolean } | null> = {
  CLOSED: null,
  OPENING: { color: '#f2a516', blink: true },
  CLOSING: { color: '#f2a516', blink: true },
  BLOCKED: { color: '#f2a516', blink: false },
  OPEN: { color: '#22c55e', blink: false },
  FAULT: { color: '#ef4444', blink: true },
};

/** Height of the ground at `x` out of the doorway, from the floor: the floor inside, the ramp, then the yard. */
const groundAt = (x: number) => (x <= 0 ? 0 : x < RAMP_LENGTH ? -(FLOOR_Y * x) / RAMP_LENGTH : -FLOOR_Y);

/** Jambs with hazard stripes, the lintel over the opening, the hatched threshold and the detection lines. */
function structuralFrame(b: Builder, d: DoorDef): void {
  const H = d.height;
  const top = H;
  const depth = FRAME_OUT - FRAME_IN;
  const mid = (FRAME_OUT + FRAME_IN) / 2;
  for (const s of [-1, 1]) {
    const z = s * DOOR_JAMB;
    b.box('paint', '#dba91b', [depth, H + 0.3, 0.22], [mid, (H + 0.3) / 2, z]);
    for (const y of [0.45, 1.25, 2.05, 2.85])
      b.box('dark', '#20262e', [depth + 0.01, 0.28, 0.225], [mid, y, z]);
  }
  b.body('#59636f', [depth + 0.04, 0.32, W + 0.6], [mid, top + 0.16, 0], 0.04);
  // threshold: hatched doorway, and the lines at which vehicles are detected, on both sides
  for (let i = 0; i < 7; i++)
    b.box(
      'paint',
      i % 2 ? '#20262e' : '#e0b021',
      [0.5, 0.012, W / 7 - 0.01],
      [-0.05, 0.006, -W / 2 + (i + 0.5) * (W / 7)],
    );
  for (const x of [-DOOR_SENSE_M + 0.5, DOOR_SENSE_M * 0.5])
    b.box('paint', '#e6ecf1', [0.1, 0.012, W], [x, groundAt(x) + 0.007, 0]);
}

/** What the leaves run in: a top rail and floor guides beside the opening, upright guides, or the bent tracks. */
function guideRails(b: Builder, d: DoorDef): void {
  const H = d.height;
  if (d.kind === 'SLIDING') {
    const reach = SLIDE_TRAVEL + SLIDE_LEAF + 0.2;
    b.box('metal', '#8e99a6', [0.1, 0.12, 2 * reach], [FACE - 0.06, H + 0.08, 0]);
    b.box('dark', '#2b323b', [0.06, 0.04, 2 * reach], [FACE - 0.06, H, 0]);
    // floor guides where the leaves park, beside the opening: nothing across the way
    for (const s of [-1, 1])
      b.box('metal', '#6b7682', [0.06, 0.03, reach - W / 2], [FACE, 0.015, (s * (reach + W / 2)) / 2]);
    return;
  }
  for (const s of [-1, 1])
    b.box('metal', '#7c8794', [0.12, H, 0.08], [FACE - 0.03, H / 2, s * (W / 2 + 0.02)]);
  if (d.kind === 'SECTIONAL') {
    const len = trackLength(H);
    for (const s of [-1, 1]) {
      const z = s * (W / 2 + 0.02);
      const pts = range(9).map((i): [number, number, number] => {
        const [x, y] = trackAt(H + (i / 8) * (Math.PI / 2) * TRACK_R, H);
        return [x - 0.03, y, z];
      });
      b.pipe('#7c8794', 0.035, pts);
      const [x0, y0] = trackAt(H + (Math.PI / 2) * TRACK_R, H);
      const [x1] = trackAt(len, H);
      b.box('metal', '#7c8794', [x0 - x1, 0.07, 0.08], [(x0 + x1) / 2, y0, z]);
      // hung from the structure above
      b.rod('metal', '#59636f', 0.03, [x1, y0, z], [x1, H + 1.1, z]);
    }
  }
}

/** Drives: the motor of a sliding door, the drum housing of a shutter, the spring shaft and opener of a sectional one. */
function motorHousing(b: Builder, d: DoorDef): void {
  const H = d.height;
  if (d.kind === 'SLIDING') {
    b.motor(FACE - 0.18, H + 0.12, SLIDE_TRAVEL + SLIDE_LEAF + 0.05, 'z', 0.55);
    return;
  }
  if (d.kind === 'ROLLING') {
    // Holds the wound curtain: round the drum, as far as it reaches when fully open.
    // Kept inside the wall: its outer face just behind the wall plane.
    const [cx, cy] = drumAt(H);
    const box = rollingHousing(H);
    b.body('#59636f', [box.size, box.size, W + 0.5], [box.x, box.y, 0], 0.08);
    b.motor(cx, cy, W / 2 + 0.45, 'z', 0.6);
    return;
  }
  const [x1, y1] = trackAt(trackLength(H), H);
  // spring shaft above the bend of the tracks, out of the way of the sections
  b.cyl('metal', '#9aa5b1', 0.035, W + 0.3, [FACE - 0.05, H + TRACK_R + 0.32, 0], 'z', 10);
  for (const s of [-1, 1])
    b.cyl('dark', '#2b323b', 0.06, 0.7, [FACE - 0.05, H + TRACK_R + 0.32, s * 0.6], 'z', 12);
  b.box('metal', '#8e99a6', [FACE - x1, 0.05, 0.1], [(FACE + x1) / 2, y1 + 0.15, 0]);
  b.motor(x1 - 0.2, y1 + 0.12, 0, 'x', 0.6);
}

/** Photo eyes inside and out, the radars that detect vehicles, bollards, and the control box with its cable. */
function safetySensors(b: Builder, d: DoorDef): void {
  const H = d.height;
  for (const s of [-1, 1]) {
    const z = s * DOOR_JAMB;
    for (const x of [FRAME_OUT + 0.06, FRAME_IN - 0.28]) {
      b.box('dark', '#1b2129', [0.08, 0.12, 0.06], [x, 0.35, z - s * 0.14]);
      b.box(
        'glow',
        s > 0 ? '#ff4d4d' : '#3fa9f5',
        [0.01, 0.03, 0.03],
        [x + Math.sign(x) * 0.041, 0.35, z - s * 0.14],
      );
    }
    // bollards: beside the ramp outside they stand on the yard, inside on the floor
    for (const [x, g] of [
      [1.0, -FLOOR_Y],
      [-1.1, 0],
    ] as const) {
      b.cyl('paint', '#e0b021', 0.09, 1.0, [x, g + 0.5, z + s * 0.25], 'y', 14);
      b.cyl('paint', '#e0b021', 0.09, 1.0, [x, 0.5, z + s * 0.25], 'y', 14);
      b.box('dark', '#20262e', [0.19, 0.1, 0.19], [x, 0.78, z + s * 0.25]);
    }
  }
  // lintel and the radar that detects vehicles, on both faces
  b.body('#59636f', [0.7, 0.32, W + 0.6], [-0.05, top + 0.16, 0], 0.04);
  for (const x of [0.33, -0.43]) {
    b.box('dark', '#1b2129', [0.14, 0.1, 0.22], [x, top - 0.05, 0], [0, 0, Math.sign(x) * -0.5]);
    b.box(
      'glow',
      '#7fd0ff',
      [0.012, 0.04, 0.12],
      [x + Math.sign(x) * 0.07, top - 0.08, 0],
      [0, 0, Math.sign(x) * -0.5],
    );
  }
  // control box with a push button and a key switch, inside, beside the opening
  b.body('#c3ccd6', [0.16, 0.42, 0.32], [FACE - 0.1, 1.45, W / 2 + 0.6], 0.02);
  b.cyl('glow', '#35c46a', 0.03, 0.02, [FACE - 0.19, 1.55, W / 2 + 0.6], 'x', 12);
  b.cyl('glow', '#e2483d', 0.03, 0.02, [FACE - 0.19, 1.45, W / 2 + 0.6], 'x', 12);
  b.cyl('metal', '#9aa5b1', 0.025, 0.02, [FACE - 0.19, 1.33, W / 2 + 0.6], 'x', 10);
  b.cable('#20262e', 0.015, [
    [FACE - 0.1, 1.66, W / 2 + 0.6],
    [FACE - 0.1, top + 0.05, W / 2 + 0.6],
    [FACE - 0.1, top + 0.3, W / 2 + 0.2],
  ]);
  if (d.kind === 'SLIDING') {
    // top rail over the opening and the wall on either side, with the drive at one end
    b.box('metal', '#8e99a6', [0.1, 0.12, 2 * W + 0.6], [FACE - 0.06, top + 0.08, 0]);
    b.box('dark', '#2b323b', [0.06, 0.04, 2 * W + 0.6], [FACE - 0.06, top - 0.0, 0]);
    b.motor(FACE - 0.18, top + 0.12, W + 0.15, 'z', 0.55);
    // floor guide
    b.box('metal', '#6b7682', [0.06, 0.03, 2 * W + 0.4], [FACE + 0.06, BASE + 0.015, 0]);
  } else {
    // vertical guide channels
    for (const s of [-1, 1])
      b.box('metal', '#7c8794', [0.12, H, 0.08], [FACE, BASE + H / 2, s * (W / 2 + 0.02)]);
    if (d.kind === 'ROLLING') {
      // drum housing with the motor on its end
      b.body('#59636f', [0.62, 0.62, W + 0.5], [FACE - 0.18, top + 0.34, 0], 0.08);
      b.motor(FACE - 0.18, top + 0.34, W / 2 + 0.45, 'z', 0.6);
    } else {
      // curved and horizontal tracks under the ceiling, a torsion spring shaft and the opener
      for (const s of [-1, 1]) {
        const z = s * (W / 2 + 0.02);
        const pts = range(7).map((i): [number, number, number] => {
          const a = (i / 6) * (Math.PI / 2);
          return [FACE - TRACK_R * (1 - Math.cos(a)), top + TRACK_R * Math.sin(a), z];
        });
        b.pipe('#7c8794', 0.035, pts);
        b.box('metal', '#7c8794', [H, 0.07, 0.08], [FACE - TRACK_R - H / 2, top + TRACK_R, z]);
        b.rod(
          'metal',
          '#59636f',
          0.03,
          [FACE - TRACK_R - H, top + TRACK_R, z],
          [FACE - TRACK_R - H, top + 1.1, z],
        );
      }
      b.cyl('metal', '#9aa5b1', 0.035, W + 0.3, [FACE - 0.08, top + 0.28, 0], 'z', 10);
      for (const s of [-1, 1])
        b.cyl('dark', '#2b323b', 0.06, 0.7, [FACE - 0.08, top + 0.28, s * 0.6], 'z', 12);
      b.box('metal', '#8e99a6', [H + 0.4, 0.05, 0.1], [FACE - TRACK_R - H / 2, top + TRACK_R + 0.15, 0]);
      b.motor(FACE - TRACK_R - H - 0.2, top + TRACK_R + 0.12, 0, 'x', 0.6);
    }
  }
  // floor: hatched doorway, and the line where vehicles are detected, on both sides
  for (let i = 0; i < 7; i++)
    b.box(
      'paint',
      i % 2 ? '#20262e' : '#e0b021',
      [0.5, 0.012, W / 7 - 0.01],
      [-0.05, BASE + 0.006, -W / 2 + (i + 0.5) * (W / 7)],
    );
  for (const x of [-DOOR_SENSE_M + 0.5, DOOR_SENSE_M * 0.5]) {
    const y = x < 0 ? BASE + 0.007 : 0.02;
    b.box('paint', '#e6ecf1', [0.1, 0.012, W], [x, y, 0]);
  }
  return b.build();
}

/** One leaf, slat or section: the moving parts, as built at their place when closed. */
function leafParts(d: DoorDef): { leaf: Part[]; slat: Part[]; section: Part[] } {
  const H = d.height;
  const leaf = new Builder();
  // steel leaf with a vision panel and a rubber edge where the two meet
  leaf.body('#a8b3bf', [0.06, H, W / 2 + 0.08], [0, H / 2, 0], 0.01, 'metal');
  leaf.box('glass', '#9fd8f0', [0.065, 0.7, W / 2 - 0.5], [0, H * 0.62, 0]);
  leaf.box('dark', '#20262e', [0.07, H, 0.05], [0, H / 2, -(W / 4 + 0.03)]);
  leaf.box('paint', '#dba91b', [0.066, 0.16, W / 2 + 0.06], [0, 0.95, 0]);
  const slat = new Builder();
  slat.box('metal', '#9aa5b1', [0.05, SLAT - 0.012, W + 0.06], [0, SLAT / 2, 0]);
  slat.box('metal', '#7c8794', [0.056, 0.012, W + 0.06], [0, SLAT - 0.006, 0]);
  const ph = H / SECTIONS;
  const section = new Builder();
  section.body('#d4dbe2', [0.05, ph - 0.02, W + 0.06], [0, ph / 2, 0], 0.008, 'metal');
  for (const z of [-W / 3, 0, W / 3]) section.box('metal', '#9aa5b1', [0.06, 0.03, 0.06], [0, ph - 0.03, z]);
  section.box('glass', '#9fd8f0', [0.055, ph * 0.35, W * 0.7], [0, ph * 0.55, 0]);
  return { leaf: leaf.build(), slat: slat.build(), section: section.build() };
}

/** Where a section of a sectional door is, `p` metres along its track from the floor. */
function onTrack(p: number, H: number): { x: number; y: number; tilt: number } {
  if (p <= H) return { x: FACE, y: BASE + p, tilt: 0 };
  const arc = (Math.PI / 2) * TRACK_R;
  if (p <= H + arc) {
    const a = (p - H) / TRACK_R;
    return { x: FACE - TRACK_R * (1 - Math.cos(a)), y: BASE + H + TRACK_R * Math.sin(a), tilt: a };
  }
  return { x: FACE - TRACK_R - (p - H - arc), y: BASE + H + TRACK_R, tilt: Math.PI / 2 };
}

const ROTATION: Record<DoorDef['side'], number> = { east: 0, west: Math.PI, south: -Math.PI / 2 };

/** Many copies of the same slat or section: one draw call per surface for all of them. */
function Copies({
  parts,
  count,
  meshes,
}: {
  parts: Part[];
  count: number;
  meshes: React.RefObject<THREE.InstancedMesh[]>;
}) {
  return (
    <>
      {parts.map((p, k) => (
        <instancedMesh
          key={p.surface}
          ref={(m) => {
            if (m) meshes.current[k] = m;
          }}
          args={[p.geometry, MATERIALS[p.surface], count]}
          castShadow={castsShadow(p.surface)}
          receiveShadow
          raycast={noRaycast}
          // Copies move far from where the geometry is: the bounds of one would hide them all.
          frustumCulled={false}
        />
      ))}
    </>
  );
}

const pose = new THREE.Object3D();
/** The two warning beacons of a door, on both faces: one mesh, lit with the door's state. */
const BEACONS = (H: number) =>
  mergeGeometries(
    [0.4, -0.5].map((x) => new THREE.SphereGeometry(0.09, 12, 8).translate(x, BASE + H + 0.42, W / 2 + 0.1)),
    false,
  )!;

function Door({ d, index }: { d: DoorDef; index: number }) {
  const parts = useMemo(() => leafParts(d), [d]);
  const beacons = useMemo(() => BEACONS(d.height), [d]);
  useEffect(
    () => () => {
      [parts.leaf, parts.slat, parts.section].flat().forEach((p) => p.geometry.dispose());
      beacons.dispose();
    },
    [parts, beacons],
  );
  const selected = useUi((s) => s.doorId === d.id);
  const selectDoor = useUi((s) => s.selectDoor);
  const leaves = useRef<(THREE.Group | null)[]>([]);
  const copies = useRef<THREE.InstancedMesh[]>([]);
  const lamp = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a3139', emissive: '#000000' }), []);
  useEffect(() => () => lamp.dispose(), [lamp]);
  const H = d.height;
  const slats = Math.ceil(H / SLAT);
  const ph = H / SECTIONS;

  useFrame(({ clock }) => {
    const open = smoothStep(Math.min(1, Math.max(0, playback.doorOpen(index))));
    const g = leaves.current;
    if (d.kind === 'SLIDING')
      [-1, 1].forEach((s, i) => {
        const leaf = g[i];
        if (leaf) leaf.position.z = s * (W / 4 + 0.02 + open * (W / 2 + 0.06));
      });
    else {
      const count = d.kind === 'ROLLING' ? slats : SECTIONS;
      for (let i = 0; i < count; i++) {
        if (d.kind === 'ROLLING') {
          const y = i * SLAT + open * H;
          pose.position.set(FACE, BASE + y, 0);
          pose.rotation.set(0, 0, 0);
          // Rolled up into the drum.
          pose.scale.setScalar(y + SLAT <= H + 0.02 ? 1 : 0);
        } else {
          const at = onTrack(i * ph + open * (H + 0.2), H);
          pose.position.set(at.x, at.y, 0);
          pose.rotation.set(0, 0, at.tilt);
          pose.scale.setScalar(1);
        }
        pose.updateMatrix();
        for (const m of copies.current) m.setMatrixAt(i, pose.matrix);
      }
      for (const m of copies.current) m.instanceMatrix.needsUpdate = true;
    }
    const state = playback.doorState(index);
    const light = state ? LIGHT[state] : null;
    const on = light && (!light.blink || Math.floor(clock.elapsedTime * 3) % 2 === 0);
    lamp.color.set(light ? light.color : '#2a3139');
    lamp.emissive.set(on ? light!.color : '#000000');
    lamp.emissiveIntensity = on ? 1.2 : 0;
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 6) selectDoor(d.id);
  };
  return (
    <group position={[d.x, 0, d.z]} rotation={[0, ROTATION[d.side], 0]}>
      {d.kind === 'SLIDING' &&
        [-1, 1].map((s, i) => (
          <group
            key={s}
            ref={(x) => {
              leaves.current[i] = x;
            }}
            position={[FACE, BASE, s * (W / 4 + 0.02)]}
          >
            <Parts parts={parts.leaf} />
          </group>
        ))}
      {d.kind === 'ROLLING' && <Copies parts={parts.slat} count={slats} meshes={copies} />}
      {d.kind === 'SECTIONAL' && <Copies parts={parts.section} count={SECTIONS} meshes={copies} />}
      <mesh geometry={beacons} material={lamp} raycast={noRaycast} />
      {/* what can be clicked: the opening */}
      <mesh position={[-0.05, BASE + H / 2, 0]} onClick={pick}>
        <boxGeometry args={[1.2, H, W + 0.6]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {selected && (
        <mesh position={[-0.05, BASE + H / 2, 0]}>
          <boxGeometry args={[1.25, H + 0.1, W + 0.7]} />
          <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.6} />
        </mesh>
      )}
    </group>
  );
}

/** Where a door's own frame is in the site. */
const placeOf = (d: DoorDef) => new THREE.Matrix4().makeRotationY(ROTATION[d.side]).setPosition(d.x, 0, d.z);

/** The frames of all the doors shown, which do not move: one mesh per surface for all of them. */
function Frames({ shown }: { shown: DoorDef[] }) {
  const parts = useMemo(() => {
    const bySurface = new Map<Part['surface'], THREE.BufferGeometry[]>();
    for (const d of shown)
      for (const p of frameParts(d)) {
        const list = bySurface.get(p.surface) ?? [];
        list.push(p.geometry.applyMatrix4(placeOf(d)));
        bySurface.set(p.surface, list);
      }
    return [...bySurface].map(([surface, list]): Part => {
      const geometry = mergeGeometries(list, false)!;
      list.forEach((g) => g.dispose());
      return { surface, geometry };
    });
  }, [shown]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return <Parts parts={parts} />;
}

export function Doors() {
  const entered = useUi((s) => s.entered);
  const floorId = useUi((s) => s.floorId);
  // Not under the floor that is open upstairs.
  const hidden = (d: DoorDef) => entered === d.buildingId && floorId !== `${d.buildingId}-1`;
  const key = DOORS.map((d) => (hidden(d) ? 0 : 1)).join('');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the doors shown
  const shown = useMemo(() => DOORS.filter((d) => !hidden(d)), [key]);
  return (
    <>
      <Frames shown={shown} />
      {DOORS.map((d, i) => (hidden(d) ? null : <Door key={d.id} d={d} index={i} />))}
    </>
  );
}
