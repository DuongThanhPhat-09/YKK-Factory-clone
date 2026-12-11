import { useFrame } from '@react-three/fiber';
import {
  BUILDINGS,
  DEPARTMENTS,
  departmentById,
  machineById,
  MACHINES,
  type ProductId,
  PRODUCTS,
  PROFILES,
  type ProductRouteDto,
} from '@twin/shared';
import { ArrowRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useResource } from '../../api';
import { statusOf, useLive } from '../../store/live';
import { useUi } from '../../store/ui';
import { floorY } from '../camera/views';
import { Label } from '../Label';
import { visualSpeed } from '../machines/drive';
import { noRaycast } from '../Parts';
import {
  LANE,
  LANES,
  buildNetwork,
  departmentPoint,
  hopsOnLane,
  type Network,
  type NetworkHop,
} from './network';
import { onRoute, PRODUCT_IDS, routeDepartments, SHARED_COLOR } from './routes';

const DIM = '#46535f';
const SPEED = 5;
const obj = new THREE.Object3D();
const color = new THREE.Color();

/** Colour of something used by these products: the product's own, or neutral when several share it. */
function colorFor(products: readonly ProductId[], chosen: ProductId | null): string {
  if (chosen) return products.includes(chosen) ? PRODUCTS.find((p) => p.id === chosen)!.color : DIM;
  return products.length === 1 ? PRODUCTS.find((p) => p.id === products[0])!.color : SHARED_COLOR;
}

const isStore = (id: string) => departmentById.get(id)!.outputStage === null;
/** Pairs of departments with goods on their way between them. */
const underWay = (): Set<string> =>
  new Set(
    useLive
      .getState()
      .live?.flow.transports.flatMap((t) =>
        t.pace > 0 ? [`${machineById.get(t.from)?.departmentId}>${machineById.get(t.to)?.departmentId}`] : [],
      ),
  );

const lineMaterial = new THREE.ShaderMaterial({
  toneMapped: false,
  vertexShader: `attribute vec3 aColor; attribute float aLength; attribute float aScroll;
    varying vec3 vC; varying float vS; varying float vLit;
    void main(){
      vC = aColor;
      vS = (position.z + .5) * aLength - aScroll;
      vLit = .72 + .28 * normal.y;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `varying vec3 vC; varying float vS; varying float vLit;
    void main(){
      float f = fract(vS / 3.2);
      float pulse = smoothstep(0., .45, f) * (1. - smoothstep(.5, .55, f));
      gl_FragColor = vec4(vC * vLit * (.62 + .5 * pulse), 1.);
      #include <colorspace_fragment>
    }`,
});

/** Conveyor lines. The bright pulses travel the way the goods do, and stand still when nothing moves. */
function Lines({ net, chosen }: { net: Network; chosen: ProductId | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = net.segments.length;
  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
    g.setAttribute('aColor', attr(3));
    g.setAttribute('aLength', attr(1));
    g.setAttribute('aScroll', attr(1));
    return g;
  }, [n]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const sources = useMemo(
    () => net.segments.map((s) => net.hops.filter((h) => s.hops.includes(h.key))),
    [net],
  );
}
