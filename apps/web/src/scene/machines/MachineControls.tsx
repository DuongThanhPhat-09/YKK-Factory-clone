import type { ThreeEvent } from '@react-three/fiber';
import { type MachineDef, STATUS_COLORS } from '@twin/shared';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { controllable, pausedNow, toggleMachine } from '../../sim/control';
import { statusOf, useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useFloorFrame } from '../floors/context';
import { Builder } from '../kit';
