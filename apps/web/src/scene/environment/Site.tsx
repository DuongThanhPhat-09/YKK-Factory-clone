import { useFrame } from '@react-three/fiber';
import { buildingById } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { uniforms } from '../materials/surfaces';
import { useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { yardParts } from '../building/Logistics';
import { ProductRoutes } from '../effects/ProductRoutes';
import { Builder } from '../kit';
import { canvasTexture, seeded, speckle } from '../materials/textures';
import { noRaycast, Parts } from '../Parts';

const SITE = { w: 290, d: 190 };
const LAWN = '#3f5231';
