import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { type BuildingDef, BUILDINGS, MACHINES } from '@twin/shared';
import { Bell, DoorOpen } from 'lucide-react';
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { simRunning, useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { type Quality, useUi } from '../../store/ui';
import { fading, LOD } from '../floors/keeper';
import { compile, type Stagehand } from '../floors/warm';
import { aheadOfQuality } from '../QualityStage';
import type { Work } from '../floors/workshop';
import { type Lod, type Part, withLod } from '../kit';
import { Label } from '../Label';
import { castsShadow, cloneSurface } from '../materials/surfaces';
import { canvasTexture, claddingTexture, signTexture } from '../materials/textures';
import { noRaycast } from '../Parts';
import { roofParts, storeyParts } from './facade';
import { STOREY_BASE, storeyShell } from './walls';

/** How visible the shell of an open building stays when it is shown as a transparent outline. */
const GHOST = 0.14;
/** Fainter still when the point is to see what moves inside. */
const XRAY = 0.06;

/** Meshes owned by one part of one building, so that it can fade without touching anything else. */
export function fadeSet(parts: Part[], extra: THREE.Material[]) {
  const surfaces = parts.map((p) => cloneSurface(p.surface));
  const all = [...surfaces, ...extra];
  const base = all.map((m) => ({ opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite }));
  const set = {
    surfaces,
    /** As last set. */
    opacity: 1,
    // Not `this`: the keeper calls it from an object of its own (see FadeParts).
    setOpacity(o: number) {
      set.opacity = o;
      all.forEach((m, i) => {
        const b = base[i]!;
        m.opacity = b.opacity * o;
        m.depthWrite = b.depthWrite && o > 0.5;
        const transparent = b.transparent || o < 1;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.needsUpdate = true;
        }
      });
    },
    dispose() {
      all.forEach((m) => m.dispose());
      parts.forEach((p) => p.geometry.dispose());
    },
  };
  return set;
}
type FadeSet = ReturnType<typeof fadeSet>;

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Moves between fully built (1) and removed (0) at a steady, eased pace. With `lift` the part first rises, then
 * dissolves, so a roof is seen to come off rather than vanish.
 */
function Fade({
  show,
  ghost = 0,
  set,
  lift = 0,
  seconds,
  children,
}: {
  show: boolean;
  /** Opacity left when hidden. */
  ghost?: number;
  set: FadeSet;
  lift?: number;
  seconds: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const k = useRef(show ? 1 : 0);
  const shown = useRef(show ? 1 : ghost);
  const casting = useRef<boolean | null>(null);
  useEffect(() => {
    const me = { group: ref.current!, setOpacity: set.setOpacity, opacity: () => shown.current };
    fading.add(me);
    return () => void fading.delete(me);
  }, [set]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const target = show ? 1 : 0;
    k.current += THREE.MathUtils.clamp(target - k.current, -dt / seconds, dt / seconds);
    const e = ease(k.current);
    const solid = lift > 0 ? ease(THREE.MathUtils.smoothstep(k.current, 0, 0.6)) : e;
    const opacity = ghost + (1 - ghost) * solid;
    if (Math.abs(opacity - shown.current) > 0.001 || casting.current === null) {
      shown.current = opacity;
      set.setOpacity(opacity);
      // A transparent wall must not darken the floor.
      const cast = opacity > 0.5;
      if (cast !== casting.current) {
        casting.current = cast;
        g.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = cast && o.userData['casts'] === true;
        });
      }
    }
    g.visible = opacity > 0.01;
    g.position.y = (1 - e) * lift;
  });
  return <group ref={ref}>{children}</group>;
}

function FadeParts({ parts, set }: { parts: Part[]; set: FadeSet }) {
  return (
    <>
      {parts.map((p, i) => (
        <mesh
          key={p.surface}
          geometry={p.geometry}
          material={set.surfaces[i]!}
          userData={{ casts: castsShadow(p.surface) }}
          receiveShadow
          raycast={noRaycast}
        />
      ))}
    </>
  );
}

/** Another quality means putting the walls together anew, which can wait until what is urgent has been done. */
const useLod = () => LOD[useDeferredValue(useUi((s) => s.drawnQuality))];

const signPlane = new THREE.PlaneGeometry(12.8, 2.1);

function storeyRes(b: BuildingDef, level: number, lod: Lod) {
  const map = claddingTexture.clone();
  // The walls repeat it every 8 m along themselves (see storeyFaces).
  map.repeat.set(1, 1);
  map.needsUpdate = true;
  const wall = new THREE.MeshStandardMaterial({ color: '#c6cdd3', map, roughness: 0.55, metalness: 0.2 });
  const sign = signTexture(b.name.toUpperCase(), b.focus);
  const signMat = new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false });
  const parts = withLod(lod, () => storeyParts(b, level));
  const set = fadeSet(parts, [wall, signMat]);
  const shell = storeyShell(b, level);
  return {
    parts,
    set,
    wall,
    signMat,
    shell,
    others: () => [new THREE.Mesh(shell, wall), new THREE.Mesh(signPlane, signMat)],
    dispose() {
      set.dispose();
      sign.dispose();
      map.dispose();
      shell.dispose();
    },
  };
}

function roofRes(b: BuildingDef, lod: Lod) {
  const parts = withLod(lod, () => roofParts(b));
  const set = fadeSet(parts, []);
  return { parts, set, dispose: () => set.dispose() };
}

interface Shell {
  parts: Part[];
  set: FadeSet;
  /** Drawn beside the parts, with materials of its own. */
  others?: () => THREE.Mesh[];
  dispose(): void;
}

/**
 * Walls and roofs put together for another quality while the picture still shows the one before, with their shaders
 * compiled (see `prepareShells`), by building part and level of detail. Made when that quality was first drawn, they
 * cost one picture 104 ms: 41 ms of it putting them together, and the rest waiting for three shaders.
 */
const ahead = new Map<string, { lod: Lod; res: Shell }>();
/** The walls and roofs shown now, by building part: how visible they are decides on the shaders. */
const shownSets = new Map<string, FadeSet>();

function take<T extends Shell>(key: string, lod: Lod, make: () => T): T {
  const got = ahead.get(key);
  if (got?.lod === lod) {
    ahead.delete(key);
    return got.res as T;
  }
  return make();
}

/** Puts together the walls and roofs of every building for `quality`, and has their shaders compiled. */
export function* prepareShells(s: Stagehand, quality: Quality): Work {
  const lod = LOD[quality];
  for (const b of BUILDINGS) {
    const jobs: [string, () => Shell][] = [
      ...b.floors.map((f): [string, () => Shell] => [`${b.id}/${f.level}`, () => storeyRes(b, f.level, lod)]),
      [`${b.id}/roof`, () => roofRes(b, lod)],
    ];
    for (const [key, make] of jobs) {
      if (ahead.get(key)?.lod === lod) continue;
      ahead.get(key)?.res.dispose();
      const res = make();
      ahead.set(key, { lod, res });
      res.set.setOpacity(shownSets.get(key)?.opacity ?? 1);
      yield;
      const meshes = [
        ...res.parts.map((p, i) => new THREE.Mesh(p.geometry, res.set.surfaces[i]!)),
        ...(res.others?.() ?? []),
      ];
      for (const m of meshes) m.receiveShadow = true;
      yield* compile(s, meshes);
    }
  }
}

/**
 * Once the quality is chosen: lets go of walls and roofs put together for a quality that is not drawn after all, and of
 * those of buildings not drawn now (one that is entered): they are made again when they are, as they always were.
 */
export function settleShells(quality: Quality): void {
  for (const [key, { lod, res }] of ahead)
    if (lod !== LOD[quality] || !shownSets.has(key)) {
      res.dispose();
      ahead.delete(key);
    }
}

aheadOfQuality.set('shells', { prepare: prepareShells, settle: settleShells });

function useShown(key: string, set: FadeSet) {
  useEffect(() => {
    shownSets.set(key, set);
    return () => {
      if (shownSets.get(key) === set) shownSets.delete(key);
    };
  }, [key, set]);
}

function Storey({ b, level, show, ghost }: { b: BuildingDef; level: number; show: boolean; ghost: number }) {
  const lod = useLod();
  const res = useMemo(() => {
    const map = claddingTexture.clone();
    // The walls repeat it every 8 m along themselves (see storeyFaces).
    map.repeat.set(1, 1);
    map.needsUpdate = true;
    const wall = new THREE.MeshStandardMaterial({ color: '#c6cdd3', map, roughness: 0.55, metalness: 0.2 });
    const sign = signTexture(b.name.toUpperCase(), b.focus);
    const signMat = new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false });
    const parts = withLod(lod, () => storeyParts(b, level));
    return {
      map,
      wall,
      sign,
      signMat,
      parts,
      set: fadeSet(parts, [wall, signMat]),
      shell: storeyShell(b, level),
    };
  }, [b, level, lod]);
  useEffect(
    () => () => {
      res.set.dispose();
      res.sign.dispose();
      res.map.dispose();
      res.shell.dispose();
    },
    [res],
  );
  const h = b.floorHeight;
  return (
    <group position={[0, STOREY_BASE + (level - 1) * h, 0]}>
      <Fade key={lod} show={show} ghost={ghost} set={res.set} seconds={0.95}>
        <mesh
          geometry={res.shell}
          material={res.wall}
          userData={{ casts: true }}
          receiveShadow
          raycast={noRaycast}
        />
        <FadeParts parts={res.parts} set={res.set} />
        {level === b.floors.length && (
          <mesh
            position={[-b.width / 2 + 8.6, h - 2.05, b.depth / 2 + 0.39]}
            material={res.signMat}
            raycast={noRaycast}
          >
            <planeGeometry args={[12.8, 2.1]} />
          </mesh>
        )}
      </Fade>
    </group>
  );
}

function Roof({ b, show }: { b: BuildingDef; show: boolean }) {
  const lod = useLod();
  const res = useMemo(() => {
    const parts = withLod(lod, () => roofParts(b));
    return { parts, set: fadeSet(parts, []) };
  }, [b, lod]);
  useEffect(() => () => res.set.dispose(), [res]);
  return (
    <group position={[0, 0.2 + b.floors.length * b.floorHeight, 0]}>
      <Fade key={lod} show={show} set={res.set} lift={16} seconds={1.2}>
        <FadeParts parts={res.parts} set={res.set} />
      </Fade>
    </group>
  );
}

const steamGeometry = new THREE.PlaneGeometry(2.6, 2.6);
const steamMaterial = new THREE.MeshBasicMaterial({
  color: '#dfe6ec',
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
  map: canvasTexture(64, 64, (c) => {
    c.clearRect(0, 0, 64, 64);
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }),
});
const obj = new THREE.Object3D();
const DYEING = MACHINES.filter((m) => m.stageId === 'dye-dye').map((m) => m.id);

/** Light vapour above the dyeing building's stacks, only while dyeing runs. */
function Steam({ y }: { y: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const t = useRef(0);
  useFrame(({ camera }, dt) => {
    if (!ref.current) return;
    obj.quaternion.copy(camera.quaternion);
    const { live } = useLive.getState();
    if (simRunning() && live && DYEING.some((id) => live.machines[id]!.rate > 1))
      t.current += Math.min(dt, 0.1) * 0.22;
    for (let i = 0; i < 42; i++) {
      const f = (t.current + i / 14) % 1;
      const stack = i % 3;
      obj.position.set(
        8 + stack * 3 + f * 4 + Math.sin(i * 2.1 + t.current) * 0.5 * f,
        y + 7.3 + f * 9,
        -12 + Math.cos(i) * f,
      );
      obj.scale.setScalar((0.4 + f * 1.7) * Math.min(1, (1 - f) * 3));
      obj.updateMatrix();
      ref.current.setMatrixAt(i, obj.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[steamGeometry, steamMaterial, 42]}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}

const outlineMaterial = new THREE.LineBasicMaterial({ color: '#22d3ee', toneMapped: false });
const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

export function Exterior({ b }: { b: BuildingDef }) {
  const selected = useUi((s) => s.building === b.id);
  const entered = useStage((s) => s.open?.startsWith(b.id) ?? false);
  const insideAny = useStage((s) => s.open !== null);
  const showShell = useUi((s) => s.showShell);
  const level = useStage((s) =>
    s.open?.startsWith(b.id) ? (b.floors.find((f) => f.id === s.open)?.level ?? 1) : 0,
  );
  const select = useUi((s) => s.selectBuilding);
  const enter = useUi((s) => s.enter);
  const showLabels = useUi((s) => s.showLabels);
  // Seen from outside, material flow needs the buildings opened up.
  const xray = useUi((s) => s.showFlow) && !insideAny;
  const server = useLive((s) => s.source === 'server');
  const oee = useLive((s) => Math.round((s.live?.kpis.buildings[b.id]?.oee ?? 0) * 100));
  const alarms = useLive((s) => s.live?.kpis.buildings[b.id]?.activeAlarms ?? 0);
  const [hover, setHover] = useState(false);
  const height = b.floors.length * b.floorHeight + 1.4;
  const edges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(b.width + 1.6, height, b.depth + 1.6)),
    [b, height],
  );
  useEffect(() => () => edges.dispose(), [edges]);

  useEffect(() => {
    if (!hover) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  return (
    <group position={[b.position[0], 0, b.position[1]]}>
      {b.floors.map((f) => (
        <Storey
          key={f.id}
          b={b}
          level={f.level}
          show={!xray && (!entered || f.level < level)}
          ghost={xray ? XRAY : entered && showShell && f.level === level ? GHOST : 0}
        />
      ))}
      <Roof b={b} show={!entered && !xray} />
      {b.id === 'F2' && !entered && !xray && <Steam y={b.floors.length * b.floorHeight + 0.2} />}
      {!entered && (
        <mesh
          position={[0, height / 2, 0]}
          material={hitMaterial}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            if (e.delta < 6) select(b.id);
          }}
          onDoubleClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            enter(b.id);
          }}
          onPointerOver={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            setHover(true);
          }}
          onPointerOut={() => setHover(false)}
        >
          <boxGeometry args={[b.width, height, b.depth]} />
        </mesh>
      )}
      {!entered && (hover || selected) && (
        <lineSegments
          geometry={edges}
          material={outlineMaterial}
          position={[0, height / 2 + 0.2, 0]}
          raycast={noRaycast}
        />
      )}
      {!insideAny && showLabels && (
        <Label position={xray ? [0, 1, b.depth / 2 + 9] : [0, height + 5, 0]} z={selected ? 30 : 10}>
          <div className="flex flex-col items-center">
            <div
              className="whitespace-nowrap rounded-lg border px-3 py-2 text-left shadow-xl"
              style={{
                background: 'rgba(9,15,26,.9)',
                borderColor: selected ? '#00d4ff' : 'rgba(90,112,150,.45)',
              }}
            >
              <button className="block text-left" onClick={() => select(b.id)}>
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  {b.name}
                  {alarms > 0 && (
                    <span
                      className="tnum flex items-center gap-1 rounded bg-crit/20 px-1.5 text-[11px] text-red-300"
                      aria-label={`${alarms} active alarm${alarms > 1 ? 's' : ''}`}
                    >
                      <Bell size={11} aria-hidden /> {alarms}
                    </span>
                  )}
                </span>
                {!xray && (
                  <span className="tnum block text-[11px] text-ink-2">
                    {server ? `OEE ${oee}%` : b.focus}
                  </span>
                )}
              </button>
              {selected && (
                <button
                  onClick={() => enter(b.id)}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-accent px-2 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-110"
                >
                  <DoorOpen size={14} aria-hidden /> Enter
                </button>
              )}
            </div>
            {!xray && <div className="h-5 w-px bg-accent/50" />}
          </div>
        </Label>
      )}
    </group>
  );
}
