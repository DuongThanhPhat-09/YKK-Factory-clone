import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById, type BuildingId } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
import { type Arm, buildingColliders, follow, floorColliders } from './collision';
import { Director, move } from './Director';
import { floorY, nearFor } from './views';

/** Width covered by the details of what is selected, in CSS pixels. */
const DETAILS = 370;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const box = new THREE.Box3();
const aim = new THREE.Vector3();
const dir = new THREE.Vector3();
const sphere = new THREE.Spherical();
const at: [number, number, number] = [0, 0, 0];
const along: [number, number, number] = [0, 0, 0];

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const ref = useRef<CameraControls>(null);
  const floorId = useStage((s) => s.target);
  // The way from one place to another leads outside of both.
  const moving = useStage((s) => s.phase === 'TRANSITIONING');
  const details = useUi((s) => s.details);
  const touring = useTour((s) => s.state !== 'off');
  const shown = useStage((s) => s.shown);
  const placements = useLive((s) => s.placements);

  // What the camera keeps out of: the walls, machines and racks of the open floor, and the other buildings.
  const colliders = useMemo(
    () => [
      ...(shown ? floorColliders(shown, placements) : []),
      ...buildingColliders(shown ? (shown.slice(0, 2) as BuildingId) : null),
    ],
    [shown, placements],
  );
  const arm = useRef<Arm>({ shown: 0, free: true });
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __twinCamera: { arm: arm.current, colliders } });
  }, [colliders]);
  const lastEnd = useRef(0);
  useFrame((_, rawDt) => {
    const c = ref.current;
    if (!c) return;
    c.getTarget(aim);
    const want = camera.position.distanceTo(aim);
    const end = c.getSpherical(sphere, true).radius;
    const a = arm.current;
    // The tour and the moves between views have paths of their own, planned around what is solid.
    if (touring || move.current || useStage.getState().phase === 'TRANSITIONING' || want < 1e-3) {
      a.shown = want;
      a.free = true;
      a.target = undefined;
      lastEnd.current = end;
      return;
    }
    // Zooming in while held back by something: from where the camera is seen, not from where it was wanted.
    if (!a.free && end < lastEnd.current - 1e-3 && a.shown < want - 0.3)
      void c.dollyTo(Math.max(c.minDistance, a.shown - (lastEnd.current - end)), true);
    lastEnd.current = c.getSpherical(sphere, true).radius;
    dir.copy(camera.position).sub(aim).divideScalar(want);
    const d = follow(a, aim.toArray(at), dir.toArray(along), want, colliders, Math.min(rawDt, 0.1));
    if (Math.abs(d - want) > 1e-4) camera.position.copy(aim).addScaledVector(dir, d);
  }, -0.5);

  // Centre the view on what the panel leaves free rather than on the canvas.
  const covered = details && size.width > 1000 ? DETAILS : 0;
  const shift = useRef({ now: 0, w: 0, h: 0 });
  useFrame((_, dt) => {
    const { width: w, height: h } = size;
    const s = shift.current;
    if (s.now === covered / 2 && s.w === w && s.h === h) return;
    const gap = covered / 2 - s.now;
    s.now = Math.abs(gap) < 0.5 || still() ? covered / 2 : s.now + gap * Math.min(1, dt * 10);
    Object.assign(s, { w, h });
    camera.setViewOffset(w, h, s.now, 0, w, h);
  });

  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    const near = nearFor(camera.position.distanceTo(c.getTarget(aim)));
    // Only a real change is worth working out the projection again.
    if (Math.abs(near - camera.near) < camera.near * 0.05) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  });

  // The point being orbited stays within the open floor, or within the site.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // The tour keeps to its own path.
    if (touring || moving) return c.setBoundary(undefined);
    if (floorId) {
      const b = buildingById.get(floorId.slice(0, 2) as BuildingId)!;
      const y = floorY(b.id, floorId);
      box.min.set(b.position[0] - b.width / 2, y, b.position[1] - b.depth / 2);
      box.max.set(b.position[0] + b.width / 2, y + b.floorHeight, b.position[1] + b.depth / 2);
    } else {
      box.min.set(-130, 0, -60);
      box.max.set(134, 30, 90);
    }
    c.setBoundary(box);
  }, [floorId, touring, moving]);

  return (
    <>
      <CameraControls
        ref={ref}
        makeDefault
        smoothTime={0.4}
        draggingSmoothTime={0.12}
        minDistance={floorId ? 2.6 : 6}
        maxDistance={floorId ? 110 : 380}
        maxPolarAngle={1.5}
        dollySpeed={0.6}
      />
      <Director covered={covered} />
    </>
  );
}
