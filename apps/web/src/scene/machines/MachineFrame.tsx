import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { type MachineDef, PROFILES, STATUS_COLORS } from '@twin/shared';
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { STATUS, StatusIcon } from '../../components/ui';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import type { Part } from '../kit';
import { Label } from '../Label';
import { MODEL_OVERRIDES } from './index';
import { BoxOutline, Outline } from './Outline';

const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** Asset supplied as a file. Used only for types listed in MODEL_OVERRIDES. */
export function GltfModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const copy = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={copy} />;
}
