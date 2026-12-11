import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById } from '@twin/shared';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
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
  const entered = useUi((s) => s.entered);
  const floorId = useUi((s) => s.floorId);
  const details = useUi((s) => s.details);
  const first = useRef(true);
  const aspect = useRef(1.6);

  // Centre the view on what the panel leaves free rather than on the canvas.
  const covered = details && size.width > 1000 ? DETAILS : 0;
  const shift = useRef({ now: 0, w: 0, h: 0 });
  aspect.current = (size.width - covered) / size.height;
}
