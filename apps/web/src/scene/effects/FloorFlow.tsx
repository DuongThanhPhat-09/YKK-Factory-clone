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

const flowMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  toneMapped: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `attribute vec3 aColor; attribute float aOn; varying vec3 vC; varying vec2 vUv; varying float vOn;
    void main(){ vC = aColor; vUv = uv; vOn = aOn; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform float uTime; varying vec3 vC; varying vec2 vUv; varying float vOn;
    void main(){
      float e = abs(vUv.y - .5);
      float f = fract(vUv.x / 1.1 - uTime * vOn + e * .5);
      float arrow = smoothstep(.0, .06, f) * (1. - smoothstep(.30, .36, f)) * (1. - smoothstep(.40, .46, e));
      float lane = 1. - smoothstep(.10, .14, e);
      vec3 c = mix(vC * .55, vC, vOn);
      gl_FragColor = vec4(mix(c, vec3(1.), arrow * .25 * vOn), max(lane * .3, arrow * mix(.35, .95, vOn)));
      #include <colorspace_fragment>
    }`,
});

/** All links of a floor as one mesh of flat ribbons. */
function ribbonGeometry(links: Link[], colorOf: (l: Link) => string): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const owner: number[] = [];
  const color = new THREE.Color();
  const white = new THREE.Color('#ffffff');
}
