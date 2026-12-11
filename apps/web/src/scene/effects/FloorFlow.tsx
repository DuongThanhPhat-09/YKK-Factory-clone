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
  links.forEach((l, i) => {
    color.set(colorOf(l)).lerp(white, 0.2);
    let len = 0;
    for (let k = 1; k < l.path.length; k++) {
      const [ax, az] = l.path[k - 1]!;
      const [bx, bz] = l.path[k]!;
      const step = Math.hypot(bx - ax, bz - az);
      const nx = (-(bz - az) / step) * (WIDTH / 2);
      const nz = ((bx - ax) / step) * (WIDTH / 2);
      const quad: [number, number, number, number][] = [
        [ax - nx, az - nz, len, 0],
        [ax + nx, az + nz, len, 1],
        [bx - nx, bz - nz, len + step, 0],
        [bx + nx, bz + nz, len + step, 1],
      ];
      // Wound so that the face looks up.
      for (const j of [0, 1, 2, 2, 1, 3]) {
        const [x, z, u, v] = quad[j]!;
        pos.push(x, 0, z);
        uv.push(u, v);
        col.push(color.r, color.g, color.b);
        owner.push(i);
      }
      len += step;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aOn', new THREE.BufferAttribute(new Float32Array(owner.length), 1));
  g.userData['owner'] = owner;
  return g;
}

/** Direction arrows on the floor. They move only while goods are on their way along the link. */
function Ribbons({ links, color }: { links: Link[]; color: string | null }) {
  const geometry = useMemo(() => ribbonGeometry(links, (l) => color ?? l.color), [links, color]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const timer = useRef(0);
  useEffect(() => {
    timer.current = 0;
  }, [geometry]);
  useFrame((_, dt) => {
    flowMaterial.uniforms['uTime']!.value += Math.min(dt, 0.1) * visualSpeed() * 0.7;
    timer.current -= dt;
    if (timer.current > 0) return;
    timer.current = 0.4;
    const moving = new Set(
      useLive.getState().live?.flow.transports.flatMap((t) => (t.pace > 0 ? [`${t.from}>${t.to}`] : [])),
    );
    const on = geometry.attributes['aOn'] as THREE.BufferAttribute;
    const owner = geometry.userData['owner'] as number[];
    for (let i = 0; i < owner.length; i++) {
      const l = links[owner[i]!]!;
      on.array[i] = moving.has(`${l.from.id}>${l.to.id}`) ? 1 : 0;
    }
    on.needsUpdate = true;
  });
  return (
    <mesh
      geometry={geometry}
      material={flowMaterial}
      position={[0, 0.035, 0]}
      raycast={noRaycast}
      renderOrder={1}
    />
  );
}

/** Material moving between the machines of one floor. */
export function FloorFlow({ floor }: { floor: FloorDef }) {
  const placements = useLive((s) => s.placements);
  const showFlow = useUi((s) => s.showFlow);
  const product = useUi((s) => s.route);
  const { data } = useResource<ProductRouteDto[]>('/routes');
  const links = useMemo(
    () => buildLinks(floor.id, placements).filter((l) => l.path.length > 1 && l.length > 0.2),
    [floor.id, placements],
  );
  const shown = useMemo(() => {
    const r = data?.find((x) => x.id === product);
    if (!r) return links;
    const depts = new Set(routeDepartments(r));
    return links.filter((l) => onRoute(depts, l.from.departmentId) && onRoute(depts, l.to.departmentId));
  }, [links, data, product]);
  const color = PRODUCTS.find((p) => p.id === product)?.color ?? null;
  return <>{showFlow && shown.length > 0 && <Ribbons links={shown} color={color} />}</>;
}
