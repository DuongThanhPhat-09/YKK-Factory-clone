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

/** Grounds in one texture: asphalt, lawns, roads, markings, parking bays. */
function groundTexture(): THREE.CanvasTexture {
  const S = 2048 / SITE.w;
  return canvasTexture(2048, Math.round(SITE.d * S), (c) => {
    const X = (x: number) => (x + SITE.w / 2) * S;
    const Z = (z: number) => (z + SITE.d / 2) * S;
    const rect = (x0: number, z0: number, x1: number, z1: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S);
    };
    c.fillStyle = LAWN;
    c.fillRect(0, 0, 2048, SITE.d * S);
    speckle(c, 2048, SITE.d * S, 40000, 0.12, 11);
    // paved yard, ring road, entrance
    rect(-116, -44, 120, 52, '#70767a');
    rect(-104, -30, 108, 28, '#7d8387');
    rect(-116, 34, 120, 46, '#53585d');
    rect(-4, 46, 8, 95, '#53585d');
    rect(-116, -44, -106, 46, '#53585d');
    rect(110, -44, 120, 46, '#53585d');
    rect(-116, -44, 120, -34, '#53585d');
    rect(-145, 78, 145, 92, '#53585d');
    speckle(c, 2048, SITE.d * S, 30000, 0.08, 5);
    // concrete aprons in front of each building
    for (const b of buildingById.values())
      rect(
        b.position[0] - b.width / 2 - 1.5,
        -b.depth / 2 - 1.5,
        b.position[0] + b.width / 2 + 1.5,
        b.depth / 2 + 8,
        '#959a9c',
      );
    c.strokeStyle = 'rgba(225,232,240,.6)';
    c.lineWidth = 0.22 * S;
    c.setLineDash([3 * S, 3 * S]);
    for (const [x0, z0, x1, z1] of [
      [-110, 40, 116, 40],
      [2, 48, 2, 78],
      [-145, 85, 145, 85],
      [-111, -40, -111, 40],
      [115, -40, 115, 40],
      [-111, -39, 115, -39],
    ] as const) {
      c.beginPath();
      c.moveTo(X(x0), Z(z0));
      c.lineTo(X(x1), Z(z1));
      c.stroke();
    }
    c.setLineDash([]);
    // parking
    rect(20, 50, 74, 72, '#5d6368');
    rect(-74, 50, -20, 72, '#5d6368');
    c.strokeStyle = 'rgba(225,232,240,.45)';
    for (const x0 of [-72, 22])
      for (let i = 0; i <= 16; i++) for (const z of [51, 65]) c.strokeRect(X(x0 + i * 3.1), Z(z), 0, 5.5 * S);
    // truck bays and pedestrian crossing
    c.strokeStyle = 'rgba(227,178,31,.7)';
    for (const x of [44, 49.5, 55, 60.5]) c.strokeRect(X(x - 2.2), Z(21), 4.4 * S, 10 * S);
    c.fillStyle = 'rgba(235,240,246,.55)';
    for (let i = 0; i < 7; i++) c.fillRect(X(-3 + i * 1.6), Z(47), 0.8 * S, 3 * S);
  });
}

function surroundings() {
  const b = new Builder();
  // perimeter wall, gate, guard house
  const post = (x: number, z: number) => b.box('paint', '#6c7783', [0.5, 2.4, 0.5], [x, 1.2, z]);
  for (let x = -124; x <= 128; x += 6) {
    post(x, -50);
    if (x < -6 || x > 10) post(x, 76);
  }
  for (let z = -50; z <= 76; z += 6) {
    post(-124, z);
    post(128, z);
  }
  b.box('dark', '#2f3843', [252, 1.6, 0.12], [2, 1.0, -50]);
  b.box('dark', '#2f3843', [118, 1.6, 0.12], [-65, 1.0, 76]);
  b.box('dark', '#2f3843', [118, 1.6, 0.12], [69, 1.0, 76]);
  b.box('dark', '#2f3843', [0.12, 1.6, 126], [-124, 1.0, 13]);
  b.box('dark', '#2f3843', [0.12, 1.6, 126], [128, 1.0, 13]);
  b.body('#c9d1d9', [5, 3.2, 4], [13, 1.6, 73], 0.1);
  b.box('glow', '#b99d63', [4.2, 1.1, 0.06], [13, 2.0, 71]);
  b.box('paint', '#2f7fd0', [6, 0.3, 5], [13, 3.3, 73]);
  b.hazard([9, 0.2, 0.15], [4, 1.1, 74.5]);
  // tank farm beside Factory 1
  for (const z of [-26, -18]) {
    b.cyl('metal', '#cdd6de', 2.6, 8, [-100, 4.4, z], 'y', 34);
    b.dome('metal', '#cdd6de', 2.6, [-100, 8.4, z]);
    for (const y of [2, 5, 7.8]) b.ring('metal', '#9aa5b1', 2.62, 0.08, [-100, y, z], [Math.PI / 2, 0, 0]);
  }
  b.pipe(
    '#4f86b8',
    0.25,
    [
      [-100, 1, -14],
      [-100, 1, -8],
      [-94, 1, -8],
    ],
    'paint',
  );
  // utility yard behind Factory 2
  for (const x of [-12, -6, 0]) b.body('#8f9ba8', [4, 3, 3], [x, 1.5, -27], 0.1);
  for (const x of [10, 16]) {
    b.cyl('paint', '#c9d1d9', 2, 4, [x, 2, -27], 'y', 30);
    b.cyl('dark', '#1b2129', 1.8, 0.1, [x, 4.05, -27], 'y', 30);
  }
  // street lights
  for (let x = -100; x <= 110; x += 21)
    for (const z of [33, 48]) {
      if (z === 48 && Math.abs(x) < 8) continue;
      b.cyl('metal', '#59636f', 0.1, 7, [x, 3.5, z], 'y', 8);
      b.box('metal', '#59636f', [0.1, 0.1, 1.6], [x, 7, z + (z < 40 ? 0.7 : -0.7)]);
      b.box('glow', '#ffe0b0', [0.3, 0.06, 0.8], [x, 6.94, z + (z < 40 ? 1.2 : -1.2)]);
    }
  return b.build();
}

function truckParts(color: string) {
  const b = new Builder();
  b.body('#e4e9ee', [2.6, 2.9, 8], [0, 2.5, 1], 0.06);
  b.box('paint', color, [2.64, 0.5, 8.02], [0, 3.2, 1]);
  b.body(color, [2.5, 2.2, 2.3], [0, 1.9, -4.4], 0.2);
  b.box('dark', '#10151c', [2.3, 0.8, 0.1], [0, 2.4, -5.53]);
  b.box('dark', '#20262e', [2.2, 0.3, 11], [0, 0.85, -0.2]);
  for (const z of [-4.4, 2.2, 3.4])
    for (const x of [-1.1, 1.1]) b.cyl('dark', '#14181d', 0.5, 0.35, [x, 0.5, z], 'x', 18);
  for (const x of [-0.8, 0.8]) b.box('glow', '#ffeccb', [0.4, 0.18, 0.05], [x, 1.1, -5.56]);
  return b.build();
}

const trees = (() => {
  const r = seeded(42);
  const list: [number, number, number][] = [];
  const put = (x: number, z: number) => list.push([x + r() * 2 - 1, z + r() * 2 - 1, 0.8 + r() * 0.6]);
  for (let x = -120; x <= 124; x += 7) put(x, -56);
  for (let z = -44; z <= 72; z += 8) {
    put(-119.5, z);
    put(124.5, z);
  }
  for (let x = -110; x <= 110; x += 8)
    if (Math.abs(x - 2) > 12 && Math.abs(Math.abs(x - 2) - 46) > 30) put(x, 60);
  for (let x = -140; x <= 140; x += 9) if (Math.abs(x - 6) > 18) put(x, 73.5);
  return list;
})();

/** Several overlapping lobes with rough surfaces read as foliage; a single ball does not. */
function crownGeometry(detail: number, count = 5): THREE.BufferGeometry {
  const r = seeded(3);
  const lobes = [
    [0, 0.1, 0, 1.25],
    [0.75, -0.35, 0.2, 0.85],
    [-0.6, -0.25, 0.55, 0.9],
    [-0.15, -0.4, -0.8, 0.85],
    [0.25, 0.75, -0.1, 0.8],
  ]
    .slice(0, count)
    .map(([x, y, z, s]) => {
      const g = new THREE.IcosahedronGeometry(s!, detail);
      const p = g.attributes['position'] as THREE.BufferAttribute;
      const bump = new Map<string, number>();
      for (let i = 0; i < p.count; i++) {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(3)).join();
        if (!bump.has(key)) bump.set(key, 0.84 + r() * 0.3);
        const k = bump.get(key)!;
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      return g.translate(x!, y!, z!);
    });
  const merged = mergeGeometries(lobes)!;
  lobes.forEach((g) => g.dispose());
  return merged;
}

/** Where lamps reach the ground at night: x, z, radius. */
const POOLS: [number, number, number][] = [];
for (let x = -100; x <= 110; x += 21)
  for (const z of [33, 48]) if (z !== 48 || Math.abs(x) >= 8) POOLS.push([x, z + (z < 40 ? 1.2 : -1.2), 8]);
for (const b of buildingById.values())
  for (let x = -b.width / 2 + 5; x < b.width / 2; x += 11)
    POOLS.push([b.position[0] + x, b.depth / 2 + 3, 6]);

const poolMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: { uNight: uniforms.uNight },
  vertexShader: `varying vec2 vUv;
    void main(){ vUv = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec2 vUv; uniform float uNight;
    void main(){ float k = max(0., 1. - length(vUv) * 2.); gl_FragColor = vec4(vec3(1., .78, .48) * k * k * uNight * .42, 1.); }`,
});

/** Lamp light on the ground at night. Cheaper than real lights, which would each be computed for every pixel. */
function LightPools() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const o = new THREE.Object3D();
    o.rotation.x = -Math.PI / 2;
    POOLS.forEach(([x, z, r], i) => {
      o.position.set(x, 0.05, z);
      o.scale.setScalar(r * 2);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame(() => {
    if (ref.current) ref.current.visible = uniforms.uNight.value > 0.02;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, poolMaterial, POOLS.length]}
      frustumCulled={false}
      raycast={noRaycast}
    >
      <planeGeometry />
    </instancedMesh>
  );
}

/** Ground, lawn and foliage. They darken when an interior is seen at night under its own lights. */
const groundMaterial = new THREE.MeshStandardMaterial({ roughness: 1 });
const lawnMaterial = new THREE.MeshStandardMaterial({ color: LAWN, roughness: 1 });
const crownMaterial = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.25 });
const lawnColor = new THREE.Color(LAWN);

function GroundTone() {
  const k = useRef(1);
  useFrame((_, dt) => {
    const dark = useUi.getState().entered !== null ? uniforms.uNight.value : 0;
    k.current += (1 - dark * 0.8 - k.current) * Math.min(1, dt * 4);
    groundMaterial.color.setScalar(k.current);
    crownMaterial.color.setScalar(k.current);
    lawnMaterial.color.copy(lawnColor).multiplyScalar(k.current);
  });
  return null;
}

/** Woodland around the site: simple crowns in clumps, so the grounds do not end in an empty plane. */
const WOODS = (() => {
  const r = seeded(21);
  const out: [number, number, number][] = [];
  const put = (x: number, z: number) => out.push([x, z, 1.5 + r() * 1.1]);
  // a belt behind the site, then scattered clumps
  for (let i = 0; i < 260; i++) put((r() - 0.5) * 380, -70 - r() * r() * 70);
  while (out.length < 640) {
    const cx = (r() - 0.5) * 800;
    const cz = (r() - 0.5) * 700;
    const n = 14 + r() * 18;
    for (let i = 0; i < n; i++) {
      const x = cx + (r() - 0.5) * (r() * 50);
      const z = cz + (r() - 0.5) * (r() * 50);
      // The side the site is viewed from stays clear.
      if (z > -66) continue;
      put(x, z);
    }
  }
  return out;
})();

function Woodland() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const crown = useMemo(() => crownGeometry(1, 3), []);
  useEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    const r = seeded(5);
    WOODS.forEach(([x, z, s], i) => {
      o.position.set(x, s * 1.5, z);
      o.rotation.set(0, i, 0);
      o.scale.set(s * 1.5, s * (1.3 + r() * 0.5), s * 1.5);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
      ref.current!.setColorAt(i, c.setHSL(0.26 + r() * 0.06, 0.42, 0.085 + r() * 0.045));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, []);
  return (
    <instancedMesh
      ref={ref}
      args={[crown, crownMaterial, WOODS.length]}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}

/** Grounds beyond the site. Fog blends them into the horizon. */
function Surroundings() {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.06, 0]}
      material={lawnMaterial}
      raycast={noRaycast}
      renderOrder={-1}
    >
      <planeGeometry args={[1400, 1400]} />
    </mesh>
  );
}

function Trees() {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const crown = useMemo(() => crownGeometry(1), []);
  useEffect(() => {
    const o = new THREE.Object3D();
    const r = seeded(9);
    const col = new THREE.Color();
    trees.forEach(([x, z, s], i) => {
      o.rotation.set(0, i, 0);
      o.position.set(x, 1.1 * s, z);
      o.scale.set(s, s, s);
      o.updateMatrix();
      trunks.current!.setMatrixAt(i, o.matrix);
      o.position.y = 3.3 * s;
      o.scale.set(s, s * (1.15 + r() * 0.35), s);
      o.updateMatrix();
      crowns.current!.setMatrixAt(i, o.matrix);
      crowns.current!.setColorAt(i, col.setHSL(0.26 + r() * 0.06, 0.42, 0.11 + r() * 0.05));
    });
    trunks.current!.instanceMatrix.needsUpdate = true;
    crowns.current!.instanceMatrix.needsUpdate = true;
    if (crowns.current!.instanceColor) crowns.current!.instanceColor.needsUpdate = true;
  }, []);
  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]} raycast={noRaycast}>
        <cylinderGeometry args={[0.14, 0.2, 2.4, 6]} />
        <meshStandardMaterial color="#5a4a3c" roughness={1} />
      </instancedMesh>
      <instancedMesh
        ref={crowns}
        args={[crown, crownMaterial, trees.length]}
        castShadow
        raycast={noRaycast}
      />
    </>
  );
}

function Cars() {
  const body = useRef<THREE.InstancedMesh>(null);
  const cabin = useRef<THREE.InstancedMesh>(null);
  const cars = useMemo(() => {
    const r = seeded(77);
    const out: [number, number, string][] = [];
    const colors = ['#c9d1d9', '#39424d', '#6c7783', '#7a2f35', '#2c4a73', '#e4e9ee'];
    for (const x0 of [-72, 22])
      for (let i = 0; i < 16; i++)
        for (const z of [53.7, 67.7])
          if (r() > 0.35) out.push([x0 + 1.55 + i * 3.1, z, colors[Math.floor(r() * colors.length)]!]);
    return out;
  }, []);
  useEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    cars.forEach(([x, z, color], i) => {
      o.position.set(x, 0.65, z);
      o.updateMatrix();
      body.current!.setMatrixAt(i, o.matrix);
      body.current!.setColorAt(i, c.set(color));
      o.position.set(x, 1.25, z + 0.2);
      o.updateMatrix();
      cabin.current!.setMatrixAt(i, o.matrix);
    });
    body.current!.instanceMatrix.needsUpdate = true;
    cabin.current!.instanceMatrix.needsUpdate = true;
    if (body.current!.instanceColor) body.current!.instanceColor.needsUpdate = true;
  }, [cars]);
  return (
    <>
      <instancedMesh ref={body} args={[undefined, undefined, cars.length]} castShadow raycast={noRaycast}>
        <boxGeometry args={[1.8, 0.7, 4.2]} />
        <meshStandardMaterial roughness={0.3} metalness={0.5} />
      </instancedMesh>
      <instancedMesh ref={cabin} args={[undefined, undefined, cars.length]} raycast={noRaycast}>
        <boxGeometry args={[1.6, 0.55, 2.2]} />
        <meshStandardMaterial color="#121820" roughness={0.1} metalness={0.4} />
      </instancedMesh>
    </>
  );
}

/** Waits at the shipping dock until the simulation sends it off with finished goods. */
function DeliveryTruck() {
  const ref = useRef<THREE.Group>(null);
  const parts = useMemo(() => truckParts('#2f7fd0'), []);
  const shown = useRef(0);
  const curve = useMemo(
    () =>
      new THREE.CatmullRomCurve3(
        [
          [66, 31],
          [66.5, 37],
          [60, 40],
          [20, 40],
          [6, 44],
          [3, 60],
          [4, 78],
          [30, 84],
          [110, 85],
          [145, 85],
        ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
        false,
        'centripetal',
      ),
    [],
  );
  useFrame((_, dt) => {
    if (!ref.current) return;
    const truck = useLive.getState().live?.flow.truck;
    if (!truck) return;
    const target = truck.progress ?? 0;
    // Back at the dock: the return journey is not simulated, so it is not shown.
    if (target < shown.current) shown.current = target;
    else shown.current += (target - shown.current) * Math.min(1, dt * 2);
    const p = curve.getPointAt(shown.current);
    const d = curve.getTangentAt(shown.current);
    ref.current.position.copy(p);
    ref.current.rotation.y = Math.atan2(-d.x, -d.z);
  });
  return (
    <group ref={ref}>
      <Parts parts={parts} />
    </group>
  );
}

export function Site() {
  const showFlow = useUi((s) => s.showFlow);
  const inside = useUi((s) => s.entered !== null);
  useMemo(() => {
    if (groundMaterial.map) return;
    groundMaterial.map = groundTexture();
    groundMaterial.needsUpdate = true;
  }, []);
  const parts = useMemo(surroundings, []);
  const yard = useMemo(yardParts, []);
  const trucks = useMemo(() => [truckParts('#2f7fd0'), truckParts('#d0782f'), truckParts('#1fa39a')], []);
  return (
    <group>
      <Surroundings />
      <Woodland />
      <GroundTone />
      <LightPools />
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={groundMaterial} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[SITE.w, SITE.d]} />
      </mesh>
      <Parts parts={parts} />
      <Parts parts={yard} />
      <Trees />
      <Cars />
      <DeliveryTruck />
      {(
        [
          [44, 0],
          [55, 1],
          [60.5, 2],
          [-54, 0],
          [-44, 1],
          [-16, 2],
        ] as const
      ).map(([x, i]) => (
        <group key={x} position={[x, 0, 27.5]} rotation={[0, Math.PI, 0]}>
          <Parts parts={trucks[i]!} />
        </group>
      ))}
      {showFlow && !inside && <ProductRoutes />}
    </group>
  );
}
