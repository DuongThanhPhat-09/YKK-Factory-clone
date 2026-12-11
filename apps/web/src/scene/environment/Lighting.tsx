import { Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useUi } from '../../store/ui';
import { uniforms } from '../materials/surfaces';
import { type LightSetup, setupFor } from './presets';

const SKY_VERTEX = `varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = p.xyww;
}`;
