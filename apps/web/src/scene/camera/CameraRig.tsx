import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById } from '@twin/shared';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { floorY, viewFor } from './views';
