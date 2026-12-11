import { type ThreeEvent, useFrame } from '@react-three/fiber';
import type { BuildingDef } from '@twin/shared';
import { Bell, DoorOpen } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { simRunning, useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { type Part, withLod } from '../kit';
import { Label } from '../Label';
import { LOD } from '../machines/FloorMachines';
import { castsShadow, cloneSurface } from '../materials/surfaces';
import { canvasTexture, claddingTexture, signTexture } from '../materials/textures';
import { noRaycast } from '../Parts';
import { roofParts, storeyParts } from './facade';

/** How visible the shell of an open building stays when it is shown as a transparent outline. */
const GHOST = 0.14;
/** Fainter still when the point is to see what moves inside. */
const XRAY = 0.06;

/** Meshes owned by one part of one building, so that it can fade without touching anything else. */
function fadeSet(parts: Part[], extra: THREE.Material[]) {
  const surfaces = parts.map((p) => cloneSurface(p.surface));
  const all = [...surfaces, ...extra];
  const base = all.map((m) => ({ opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite }));
  return {
    surfaces,
    setOpacity(o: number) {
      all.forEach((m, i) => {
        const b = base[i]!;
        m.opacity = b.opacity * o;
        m.depthWrite = b.depthWrite && o > 0.5;
        const transparent = b.transparent || o < 1;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.needsUpdate = true;
        }
      });
    },
    dispose() {
      all.forEach((m) => m.dispose());
      parts.forEach((p) => p.geometry.dispose());
    },
  };
}
type FadeSet = ReturnType<typeof fadeSet>;

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Moves between fully built (1) and removed (0) at a steady, eased pace. With `lift` the part first rises, then
 * dissolves, so a roof is seen to come off rather than vanish.
 */
function Fade({
  show,
  ghost = 0,
  set,
  lift = 0,
  seconds,
  children,
}: {
  show: boolean;
  /** Opacity left when hidden. */
  ghost?: number;
  set: FadeSet;
  lift?: number;
  seconds: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const k = useRef(show ? 1 : 0);
  const shown = useRef(show ? 1 : ghost);
  const casting = useRef<boolean | null>(null);
}
