import { useFrame } from '@react-three/fiber';
import { crossingKerbs, floorOrigin, type Rect, VEHICLES, WALKS } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simRunning } from '../../store/live';
import { useUi } from '../../store/ui';
import { motions, playback } from '../flow/FlowGoods';
import { Builder, range } from '../kit';
import { inOneDraw } from '../materials/solid';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { people } from '../people/People';
import { degraded, still } from '../quality';

const o = new THREE.Object3D();

// ------------------------------------------------------------------ fans

/** Blades around the origin, turning about z. */
function bladesOf(radius: number, blades: number, width: number, pitch: number): THREE.BufferGeometry {
  const b = new Builder();
  for (const k of range(blades)) {
    const a = (k * 2 * Math.PI) / blades;
  }
}
