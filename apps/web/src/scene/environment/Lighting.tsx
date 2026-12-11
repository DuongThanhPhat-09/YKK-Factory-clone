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
const SKY_FRAGMENT = `varying vec3 vDir;
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround;
void main(){
  float h = normalize(vDir).y;
  vec3 c = mix(uHorizon, uTop, pow(clamp(h * 1.6, 0., 1.), .65));
  c = mix(c, uGround, smoothstep(0., -.16, h));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;

const skyGeometry = new THREE.SphereGeometry(1, 32, 24);
const colorTarget = new THREE.Color();

/**
 * One fixed set of lights whose values move smoothly between presets. The number of lights never changes, so
 * switching a preset does not recompile any shader.
 */
export function Lighting() {
  const quality = useUi((s) => s.quality);
  const preset = useUi((s) => s.lighting);
  const entered = useUi((s) => s.entered);
  const floorId = useUi((s) => s.floorId);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const inside = entered !== null;
  const setup = setupFor(preset, inside);
  const wanted = useRef<LightSetup>(setup);
  wanted.current = setup;
  const started = useRef(false);

  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uGround: { value: new THREE.Color() },
        },
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
      }),
    [],
  );
  const fog = useMemo(() => new THREE.Fog('#ffffff', 260, 760), []);
  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
      sky.dispose();
    };
  }, [scene, fog, sky]);
  useEffect(() => {
    uniforms.uDetail.value = quality === 'LOW' ? 0 : 1;
  }, [quality]);

  // The shadow frustum follows the area being looked at, so resolution goes where it is needed.
  const size = quality === 'HIGH' ? 4096 : 2048;
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    const b = entered ? buildingById.get(entered)! : null;
    const y = b && floorId ? (Number(floorId.slice(-1)) - 1) * b.floorHeight : 0;
    const c = b ? b.position : ([2, 8] as const);
    target.position.set(c[0], y, c[1]);
    l.position.set(c[0] - (b ? 18 : 80), y + (b ? 60 : 110), c[1] + (b ? 26 : 70));
    const cam = l.shadow.camera;
    const r = b ? 38 : 130;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 1;
    cam.far = b ? 140 : 360;
    cam.updateProjectionMatrix();
    target.updateMatrixWorld();
  }, [entered, floorId, target, size]);

  // Moving parts are small: refreshing shadows every second frame saves time and cannot be seen.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  const frame = useRef(0);
}
