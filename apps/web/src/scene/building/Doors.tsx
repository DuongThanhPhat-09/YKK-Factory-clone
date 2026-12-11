import { type ThreeEvent, useFrame } from '@react-three/fiber';
import {
  DOOR_SENSE_M,
  DOOR_WIDTH,
  type DoorDef,
  type DoorState,
  DOORS,
  FLOOR_Y,
  smoothStep,
} from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useUi } from '../../store/ui';
import { playback } from '../flow/FlowGoods';
import { Builder, type Part, range } from '../kit';
import { castsShadow, MATERIALS } from '../materials/surfaces';
import { noRaycast, Parts } from '../Parts';

/**
 * Automatic doors. How far each is open comes from the server, for the moment the vehicles are shown at, so a door is
 * always open before a vehicle drives through it. Conceptual designs: a bi-parting sliding door, a rolling shutter
 * and a sectional loading door.
 *
 * Built in the frame of the door: x out of the building, y up, z along the wall. The leaves run on the inside face of
 * the wall, in front of it, never through it.
 */
const W = DOOR_WIDTH;
const BASE = FLOOR_Y;
/** Inside face of the wall, where the leaves run. */
const FACE = -0.34;
const SLAT = 0.2;
const SECTIONS = 5;
const TRACK_R = 0.42;

const LIGHT: Record<DoorState, { color: string; blink: boolean } | null> = {
  CLOSED: null,
  OPENING: { color: '#f2a516', blink: true },
  CLOSING: { color: '#f2a516', blink: true },
  BLOCKED: { color: '#f2a516', blink: false },
  OPEN: { color: '#22c55e', blink: false },
  FAULT: { color: '#ef4444', blink: true },
};

/** What does not move: frame, rails, motor, control box, sensors, barriers and floor markings. */
function frameParts(d: DoorDef): Part[] {
  const b = new Builder();
  const H = d.height;
  const top = BASE + H;
}
