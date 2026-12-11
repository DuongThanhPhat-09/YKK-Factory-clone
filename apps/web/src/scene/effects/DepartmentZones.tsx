import { useFrame } from '@react-three/fiber';
import { departmentsOnFloor, type FloorDef, type ProductRouteDto } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useResource } from '../../api';
import { useUi } from '../../store/ui';
import { noRaycast } from '../Parts';
import { onRoute, routeDepartments } from './routes';
