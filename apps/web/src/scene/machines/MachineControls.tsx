import type { ThreeEvent } from '@react-three/fiber';
import { type MachineDef, STATUS_COLORS } from '@twin/shared';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { controllable, pausedNow, toggleMachine } from '../../sim/control';
import { statusOf, useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useFloorFrame } from '../floors/context';
import { Builder } from '../kit';
import { Label } from '../Label';
import { inOneDraw } from '../materials/solid';
import { MATERIALS } from '../materials/surfaces';
import { noRaycast } from '../Parts';
import { PICK } from '../pick';
import { controlOf, type ControlPlace, machineModel, type ModelType, variantOf } from './index';

/*
 * The red stop buttons on the machines' control panels. Each one pauses its own machine, and nothing else; pressed in, it
 * resumes it. The button is latched while the machine is paused, and the ring around it lights amber, the colour of a
 * pause. The status of the machine is shown by the pilot lamp beside it and by its stack light.
 */

/** How far the head goes in when it is latched, and how fast it moves, per second. */
export const PRESS_DEPTH = 0.022;
const PRESS_RATE = 14;
/** Radius of the area that takes a click, much larger than the button itself. */
export const HIT_RADIUS = 0.16;

const head = inOneDraw(
  new Builder().cyl('plastic', '#cf2a20', 0.05, 0.032, [0, 0, 0.016], 'z', 22).build(),
)[0]!;
