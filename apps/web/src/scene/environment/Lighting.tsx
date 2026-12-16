import { Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { buildingById, type BuildingId } from '@twin/shared';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { degraded, shadowEvery, useDegraded } from '../quality';
import { lampGrid, uniforms } from '../materials/surfaces';
import { inspectionFill, interiorLight, type LightSetup, setupFor, shadowSetup } from './presets';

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
/** Where the fill light comes from, unless a machine is looked at closely. */
const FILL_FROM = new THREE.Vector3(90, 50, -80);
const aim = new THREE.Vector3();
const from = new THREE.Vector3();

/**
 * One fixed set of lights whose values move smoothly between presets. The number of lights never changes, so
 * switching a preset does not recompile any shader.
 */
export function Lighting() {
  const quality = useUi((s) => s.drawnQuality);
  const bare = useDegraded((s) => s.bare);
  const preset = useUi((s) => s.lighting);
  const floorId = useStage((s) => s.open);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { getTarget?: (v: THREE.Vector3) => THREE.Vector3 } | null;
  const inspecting = useUi((s) => s.machineId !== null && s.closeUp);
  const inspect = useRef(0);
  const fillTarget = useMemo(() => new THREE.Object3D(), []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const inside = floorId !== null;
  const setup = setupFor(preset, inside);
  const wanted = useRef<LightSetup>(setup);
  wanted.current = setup;
  const insideNow = useRef(inside);
  insideNow.current = inside;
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
  const shadows = shadowSetup(quality, bare);
  const size = shadows.size;
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    const b = floorId ? buildingById.get(floorId.slice(0, 2) as BuildingId)! : null;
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
    // Where the ceiling lamps of this floor are, for their pools of light at night.
    if (b) {
      uniforms.uLamps.value.set(...lampGrid(b.position, b.width, b.depth));
      uniforms.uLampsOn.value.x = y;
    }
  }, [floorId, target, size]);

  // Moving parts are small: refreshing shadows every second frame saves time and cannot be seen.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  const frame = useRef(0);

  useFrame((_, dt) => {
    if (frame.current++ % shadowEvery(degraded.level) === 0) gl.shadowMap.needsUpdate = true;
    // three uploads instances once per frame number, and counts on only after it has collected what to draw. What cast
    // a shadow in the last frame is then taken for done, and would be drawn one frame late whenever shadows are kept.
    gl.info.render.frame++;
    const w = wanted.current;
    if (!hemi.current || !sun.current || !fill.current) return;
    const k = started.current ? 1 - Math.exp(-dt * 3) : 1;
    started.current = true;
    const near = (from: number, to: number) => from + (to - from) * k;
    hemi.current.intensity = near(hemi.current.intensity, w.hemi[2]);
    hemi.current.color.lerp(colorTarget.set(w.hemi[0]), k);
    hemi.current.groundColor.lerp(colorTarget.set(w.hemi[1]), k);
    sun.current.intensity = near(sun.current.intensity, w.sun[1]);
    sun.current.color.lerp(colorTarget.set(w.sun[0]), k);
    sun.current.shadow.intensity = near(sun.current.shadow.intensity, w.shadow);
    inspect.current = near(inspect.current, inspecting && inside ? 1 : 0);
    fill.current.intensity = near(fill.current.intensity, w.fill[1] + 0.45 * inspect.current);
    if (inspect.current > 0.001 && controls?.getTarget) {
      controls.getTarget(aim);
      inspectionFill(camera.position, aim, from);
      fill.current.position.lerpVectors(FILL_FROM, from, inspect.current);
      fillTarget.position.copy(aim).multiplyScalar(inspect.current);
    } else {
      fill.current.position.copy(FILL_FROM);
      fillTarget.position.set(0, 0, 0);
    }
    fillTarget.updateMatrixWorld();
    fill.current.color.lerp(colorTarget.set(w.fill[0]), k);
    scene.environmentIntensity = near(scene.environmentIntensity, w.env);
    (sky.uniforms['uTop']!.value as THREE.Color).lerp(colorTarget.set(w.sky[0]), k);
    (sky.uniforms['uHorizon']!.value as THREE.Color).lerp(colorTarget.set(w.sky[1]), k);
    (sky.uniforms['uGround']!.value as THREE.Color).lerp(colorTarget.set(w.sky[2]), k);
    fog.color.lerp(colorTarget.set(w.sky[1]), k);
    uniforms.uNight.value = near(uniforms.uNight.value, w.night);
    const lamps = uniforms.uLampsOn.value;
    const within = interiorLight(w, insideNow.current);
    lamps.y = near(lamps.y, within.pools);
    lamps.z = near(lamps.z, within.windows);
  });

  return (
    <>
      <mesh
        geometry={skyGeometry}
        material={sky}
        frustumCulled={false}
        renderOrder={-100}
        raycast={() => null}
      />
      <hemisphereLight ref={hemi} />
      <primitive object={target} />
      <directionalLight
        key={size}
        ref={sun}
        target={target}
        castShadow={shadows.cast}
        userData={{ sun: true }}
        shadow-mapSize={[size, size]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
      />
      <primitive object={fillTarget} />
      <directionalLight ref={fill} position={[90, 50, -80]} target={fillTarget} />
      {/* Procedural reflections: no downloaded HDR. */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#4a5561']} />
        <Lightformer
          form="rect"
          intensity={3}
          color="#eef4ff"
          position={[0, 12, 0]}
          rotation-x={Math.PI / 2}
          scale={[22, 22, 1]}
        />
        {[-9, -3, 3, 9].map((x) => (
          <Lightformer
            key={x}
            form="rect"
            intensity={5}
            color="#ffffff"
            position={[x, 8, -8]}
            rotation-x={Math.PI / 3}
            scale={[2, 10, 1]}
          />
        ))}
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#ffdfb8"
          position={[-14, 4, 6]}
          rotation-y={Math.PI / 2}
          scale={[16, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#b5d8ff"
          position={[14, 4, -4]}
          rotation-y={-Math.PI / 2}
          scale={[16, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#ffffff"
          position={[0, 2, 14]}
          rotation-y={Math.PI}
          scale={[24, 5, 1]}
        />
      </Environment>
    </>
  );
}
