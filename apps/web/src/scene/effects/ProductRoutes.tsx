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
  useLayoutEffect(() => {
    net.segments.forEach((s, i) => {
      const a = new THREE.Vector3(...s.a);
      const b = new THREE.Vector3(...s.b);
      const length = a.distanceTo(b);
      const lit = !chosen || s.products.includes(chosen);
      obj.position.copy(a).add(b).multiplyScalar(0.5);
      obj.up.set(0, s.a[1] === s.b[1] ? 1 : 0, s.a[1] === s.b[1] ? 0 : 1);
      // Local +z points the way the goods travel.
      obj.lookAt(b);
      obj.scale.set(lit ? 0.85 : 0.3, lit ? 0.35 : 0.2, length + (lit ? 0.6 : 0.2));
      obj.updateMatrix();
      ref.current!.setMatrixAt(i, obj.matrix);
      color.set(colorFor(s.products, chosen)).toArray(geometry.attributes['aColor']!.array, i * 3);
      geometry.attributes['aLength']!.array[i] = length;
    });
    obj.up.set(0, 1, 0);
    ref.current!.instanceMatrix.needsUpdate = true;
    geometry.attributes['aColor']!.needsUpdate = true;
    geometry.attributes['aLength']!.needsUpdate = true;
  }, [net, chosen, geometry]);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1) * visualSpeed() * SPEED;
    const going = underWay();
    const scroll = geometry.attributes['aScroll'] as THREE.InstancedBufferAttribute;
    for (let i = 0; i < n; i++)
      if (sources[i]!.some((h) => (!chosen || h.products.includes(chosen)) && going.has(`${h.from}>${h.to}`)))
        scroll.array[i] = (scroll.array[i]! + step) % 3.2;
    scroll.needsUpdate = true;
  });
  return (
    <instancedMesh
      key={n}
      ref={ref}
      args={[geometry, lineMaterial, n]}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}

/** Plan of every floor: its slab, its departments, and a plain block for each machine. */
function Plan({ marked }: { marked: ReadonlySet<string> | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const placements = useLive((s) => s.placements);
  const faults = useLive(() =>
    MACHINES.filter((m) => statusOf(m.id) === 'FAULT')
      .map((m) => m.id)
      .join(),
  );
  useLayoutEffect(() => {
    const down = new Set(faults.split(','));
    MACHINES.forEach((m, i) => {
      const b = BUILDINGS.find((x) => x.id === m.buildingId)!;
      const p = placements[m.id] ?? m;
      const { footprint, height } = PROFILES[m.type];
      const lit = !marked || onRoute(marked, m.departmentId);
      obj.position.set(b.position[0] + p.x, floorY(b.id, m.floorId) + height / 2, b.position[1] + p.z);
      obj.rotation.set(0, (-p.rotation * Math.PI) / 180, 0);
      obj.scale.set(footprint[0] * 0.8, height, footprint[1] * 0.8);
      obj.updateMatrix();
      ref.current!.setMatrixAt(i, obj.matrix);
      ref.current!.setColorAt(i, color.set(down.has(m.id) ? '#ef4444' : lit ? '#7f8d9b' : '#465260'));
    });
    obj.rotation.set(0, 0, 0);
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, [placements, faults, marked]);
  return (
    <>
      {BUILDINGS.flatMap((b) =>
        b.floors.map((f) => (
          <mesh
            key={f.id}
            position={[b.position[0], floorY(b.id, f.id) - 0.06, b.position[1]]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={f.level * 3}
            raycast={noRaycast}
          >
            <planeGeometry args={[b.width, b.depth]} />
            <meshBasicMaterial
              color="#18222e"
              transparent
              opacity={f.level === 1 ? 0.8 : 0.15}
              depthWrite={false}
            />
          </mesh>
        )),
      )}
      {DEPARTMENTS.map((d) => {
        const [x, y, z] = departmentPoint(d.id);
        const lit = !marked || onRoute(marked, d.id);
        return (
          <mesh
            key={d.id}
            position={[x, y + 0.04, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={Number(d.floorId.slice(-1)) * 3 + 1}
            raycast={noRaycast}
          >
            <planeGeometry args={[d.zone.x1 - d.zone.x0, d.zone.z1 - d.zone.z0]} />
            <meshBasicMaterial
              color={d.color}
              transparent
              opacity={lit ? (d.floorId.endsWith('1') ? 0.5 : 0.2) : 0.05}
              depthWrite={false}
            />
          </mesh>
        );
      })}
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, MACHINES.length]}
        renderOrder={8}
        frustumCulled={false}
        raycast={noRaycast}
      >
        <boxGeometry />
        <meshStandardMaterial roughness={0.8} transparent opacity={0.5} depthWrite={false} />
      </instancedMesh>
    </>
  );
}

const BOX = 'whitespace-nowrap rounded-md border px-2 py-1 text-[11px] text-ink shadow-lg';
const boxStyle = (border: string) => ({ background: 'rgba(9,15,26,.92)', borderColor: border });

/** How far toward the viewer a label stands, as a share of the zone's depth. Set where neighbours would collide. */
const LABEL_FRONT: Record<string, number> = { WH3: 0.55, PCK: 0.06, VIS: -0.25 };

function DepartmentLabel({
  id,
  n,
  border,
  sends,
}: {
  id: string;
  n: number | null;
  border: string;
  /** What goes on to another department of the same building. The lanes label the rest. */
  sends: NetworkHop[];
}) {
  const select = useUi((s) => s.selectDepartment);
  const [x, y, z] = departmentPoint(id);
  const d = departmentById.get(id)!;
  return (
    <Label position={[x, y + 1, z + (d.zone.z1 - d.zone.z0) * (LABEL_FRONT[id] ?? 0.3)]} z={26}>
      <button onClick={() => select(id)} className={`${BOX} text-left`} style={boxStyle(border)}>
        <span className="flex items-center gap-1.5">
          {n !== null && <b className="tnum">{n}</b>}
          {d.short}
        </span>
        {sends.map((h) => (
          <span key={h.key} className="flex items-center gap-1 text-[10px] text-ink-2">
            {h.material} <ArrowRight size={10} /> {departmentById.get(h.to)!.short}
          </span>
        ))}
      </button>
    </Label>
  );
}

/** What passes through a lane, and where it goes. */
function LaneLabel({
  hops,
  lane,
  chosen,
}: {
  hops: NetworkHop[];
  lane: (typeof LANES)[number];
  chosen: ProductId | null;
}) {
  const rows = new Map<string, { to: string[]; products: Set<ProductId> }>();
  for (const h of hopsOnLane(hops, lane)) {
    // With every product shown, the materials only one of them uses are listed together.
    const material = !chosen && isStore(h.from) && h.products.length === 1 ? 'Raw materials' : h.material;
    const row = rows.get(material) ?? { to: [], products: new Set<ProductId>() };
    const name = departmentById.get(h.to)!.short;
    if (!row.to.includes(name)) row.to.push(name);
    h.products.forEach((p) => row.products.add(p));
    rows.set(material, row);
  }
  if (rows.size === 0) return null;
  return (
    <Label position={[(lane.from + lane.to) / 2, LANE.roof + 0.6, LANE.z]} z={30} interactive={false}>
      {/* Sits above the lane, on a stem that points at it. */}
      <div className="flex -translate-y-1/2 flex-col items-center">
        <div className={`${BOX} space-y-0.5`} style={boxStyle('rgba(90,112,150,.6)')}>
          {[...rows].map(([material, r]) => (
            <div key={material} className="flex items-center gap-1.5">
              <i className="size-2 rounded-full" style={{ background: colorFor([...r.products], chosen) }} />
              {material}
              <ArrowRight size={11} className="text-ink-3" />
              <span className="text-ink-2">{r.to.join(', ')}</span>
            </div>
          ))}
        </div>
        <div className="h-8 w-px bg-ink-3" />
      </div>
    </Label>
  );
}

/** How goods travel between departments, seen from outside. A view only: it never affects the simulation. */
export function ProductRoutes() {
  const chosen = useUi((s) => s.route);
  const { data } = useResource<ProductRouteDto[]>('/routes');
  const net = useMemo(() => (data ? buildNetwork(data) : null), [data]);
  const lit = useMemo(
    () => net?.hops.filter((h) => !chosen || h.products.includes(chosen)) ?? [],
    [net, chosen],
  );
  const order = useMemo(() => {
    const ids = chosen ? [chosen] : PRODUCT_IDS;
    return [...new Set(ids.flatMap((id) => routeDepartments(data?.find((r) => r.id === id) ?? EMPTY)))];
  }, [data, chosen]);
  const marked = useMemo(() => (chosen ? new Set(order) : null), [chosen, order]);
  if (!net) return null;
  const border = chosen ? colorFor([chosen], chosen) : 'rgba(90,112,150,.6)';
  return (
    <>
      <Plan marked={marked} />
      {net.segments.length > 0 && <Lines net={net} chosen={chosen} />}
      {order.map((id, i) => (
        <DepartmentLabel
          key={id}
          id={id}
          n={chosen ? i + 1 : null}
          border={border}
          sends={chosen ? lit.filter((h) => h.from === id && buildingOf(h.to) === buildingOf(id)) : []}
        />
      ))}
      {LANES.map((b) => (
        <LaneLabel key={b.from} hops={lit} lane={b} chosen={chosen} />
      ))}
    </>
  );
}

const buildingOf = (departmentId: string) => departmentById.get(departmentId)!.buildingId;
const EMPTY = { streams: [], tail: [] } as unknown as ProductRouteDto;
