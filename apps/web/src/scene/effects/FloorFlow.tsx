import { useFrame } from '@react-three/fiber';
import { type FloorDef, PRODUCTS, type ProductRouteDto } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useResource } from '../../api';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { visualSpeed } from '../machines/drive';
import { noRaycast } from '../Parts';
import { buildLinks, type Link, onRoute, routeDepartments } from './routes';

const WIDTH = 0.5;
