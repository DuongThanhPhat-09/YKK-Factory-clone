import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { type Quality, useUi } from '../store/ui';
import { compile, linked, meshesIn, type Stagehand } from './floors/warm';
import type { Work } from './floors/workshop';
import { LEVELS, useDegraded } from './quality';
