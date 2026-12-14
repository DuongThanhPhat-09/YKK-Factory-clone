import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById } from '@twin/shared';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
import { machinePorts } from '../machines';
import { floorY, viewFor } from './views';

/** Width covered by the details of what is selected, in CSS pixels. */
const DETAILS = 370;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const box = new THREE.Box3();

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const ref = useRef<CameraControls>(null);
  const tick = useUi((s) => s.cameraTick);
  const closeUp = useUi((s) => s.closeUp);
  const part = useUi((s) => s.machinePart);
  const entered = useUi((s) => s.entered);
  const floorId = useUi((s) => s.floorId);
  const details = useUi((s) => s.details);
  const touring = useTour((s) => s.state !== 'off');
  const first = useRef(true);
  const aspect = useRef(1.6);

  // Centre the view on what the panel leaves free rather than on the canvas.
  const covered = details && size.width > 1000 ? DETAILS : 0;
  const shift = useRef({ now: 0, w: 0, h: 0 });
  aspect.current = (size.width - covered) / size.height;
  useFrame((_, dt) => {
    const { width: w, height: h } = size;
    const s = shift.current;
    if (s.now === covered / 2 && s.w === w && s.h === h) return;
    const gap = covered / 2 - s.now;
    s.now = Math.abs(gap) < 0.5 || still() ? covered / 2 : s.now + gap * Math.min(1, dt * 10);
    Object.assign(s, { w, h });
    camera.setViewOffset(w, h, s.now, 0, w, h);
  });

  // The point being orbited stays within the open floor, or within the site.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // The tour keeps to its own path.
    if (touring) return c.setBoundary(undefined);
    if (entered && floorId) {
      const b = buildingById.get(entered)!;
      const y = floorY(entered, floorId);
      box.min.set(b.position[0] - b.width / 2, y, b.position[1] - b.depth / 2);
      box.max.set(b.position[0] + b.width / 2, y + b.floorHeight, b.position[1] + b.depth / 2);
    } else {
      box.min.set(-130, 0, -60);
      box.max.set(134, 30, 90);
    }
    c.setBoundary(box);
  }, [entered, floorId, touring]);

  useEffect(() => {
    const s = useUi.getState();
    const c = ref.current;
    const v = viewFor(s, useLive.getState().placements, machinePorts);
    if (!v || !c) return;
    // Poses are composed for a wide view; step back when the panels leave less room.
    const near = s.machineId && s.machinePart !== 'overview';
    const k = near
      ? 1
      : THREE.MathUtils.clamp((s.machineId || s.focusId ? 1.25 : 1.6) / aspect.current, 1, 1.8);
    for (let i = 0; i < 3; i++) v[i] = v[i + 3]! + (v[i]! - v[i + 3]!) * k;
    if (first.current) {
      // Opening move: approach from further out.
      first.current = false;
      void c.setLookAt(v[0] - 60, v[1] + 60, v[2] + 90, v[3], v[4], v[5], false);
    }
    // Long journeys take longer than small adjustments.
    const distance = Math.hypot(v[0] - camera.position.x, v[1] - camera.position.y, v[2] - camera.position.z);
    c.smoothTime = THREE.MathUtils.clamp(0.35 + distance / 220, 0.4, 0.8);
    // Turn the short way round.
    c.normalizeRotations();
    void c.setLookAt(...v, !still());
  }, [tick, closeUp, part, camera]);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      draggingSmoothTime={0.12}
      minDistance={entered ? 2.6 : 6}
      maxDistance={entered ? 110 : 380}
      maxPolarAngle={1.5}
      dollySpeed={0.6}
    />
  );
}
