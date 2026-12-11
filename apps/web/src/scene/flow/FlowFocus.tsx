import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  type BatchDto,
  buildingById,
  handover,
  machineById,
  materialById,
  type PlacementMap,
  type Point3,
  PROFILES,
} from '@twin/shared';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { useLive } from '../../store/live';
import { useTrace } from '../../store/trace';
import { useUi } from '../../store/ui';
import { floorY } from '../camera/views';
import { Label } from '../Label';
import { noRaycast } from '../Parts';
import { drawnAt } from './FlowGoods';
import { CAUSE, CATEGORY, categoryColor, matches, onFloor, pathOf } from './where';

const PAST = CATEGORY.intermediate;
const NEXT = CATEGORY.finished;

interface Stroke {
  path: readonly Point3[];
  color: string;
}

/** Lines along transport paths. On an open floor, only the stretches on that floor. */
function Strokes({ strokes, width, opacity }: { strokes: Stroke[]; width: number; opacity: number }) {
  const floorId = useUi((s) => (s.entered ? s.floorId : null));
}
