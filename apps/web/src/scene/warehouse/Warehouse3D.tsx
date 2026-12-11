import { useFrame } from '@react-three/fiber';
import { machineById, slotCount, type WarehouseDef } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simRunning, statusOf, useLive } from '../../store/live';
import { Builder, range, type V3 } from '../kit';
import { STOPPED } from '../machines/drive';
import { MachineFrame } from '../machines/MachineFrame';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast, Parts } from '../Parts';
import { craneAt, CraneClock, newPose } from './crane';
import { BASE, BAY, LEVEL, RACK_D, RACK_X, slotPosition } from './slots';

const BLUE = '#2b5f9e';
const ORANGE = '#d9732a';

/** Where the status light of a storage system stands. */
export const asrsBeacon = (w: WarehouseDef): V3 => [3.5, 2.3, (w.bays * BAY) / 2 + 0.6];

function rackParts(w: WarehouseDef) {
  const b = new Builder(true);
  const len = w.bays * BAY;
  const h = BASE + w.levels * LEVEL;
}
