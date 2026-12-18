import { buildingById, BUILDINGS, type BuildingId, type MachineDef, MACHINES } from '@twin/shared';
import * as THREE from 'three';
import { create } from 'zustand';
import type { Quality } from '../../store/ui';
import type { Placements } from '../camera/views';
import type { Lod } from '../kit';
import { machineModel, MODEL_OVERRIDES, type ModelType, variantOf } from '../machines';
import { inOneDraw } from '../materials/solid';
import { FLOOR_PATCH, patch } from '../materials/surfaces';
import { canPack, painting, rest } from './painting';
import { IN_FLIGHT, inFlight } from '../coordinator';
import { compile, linked, meshesIn, occasional, type Stagehand, upload } from './warm';
import { type Work, Workshop } from './workshop';

const FLOORS = BUILDINGS.flatMap((b) => b.floors);

export const LOD: Record<Quality, Lod> = { LOW: 0, MEDIUM: 1, HIGH: 2 };
/**
 * Painted floors that stay on the graphics card. Packed, all of them take 25 MB. Where they cannot be packed, each takes
 * up to 40 MB, so only those used last stay, and the others are painted again when they are asked for.
 */
export const KEEP_MAPS = { packed: FLOORS.length, plain: 3 };
/** Width of a painted floor in pixels. */
const MAP_WIDTH: Record<Quality, number> = { LOW: 1536, MEDIUM: 3072, HIGH: 3072 };

/** A floor as it is drawn at one quality. */
export interface Kept {
  key: string;
  floorId: string;
  quality: Quality;
}
export const keyOf = (floorId: string, quality: Quality) => `${floorId}:${quality}`;

/** Which version of each floor is complete and may be shown. */
export const useDrawn = create<Record<string, string>>(() => ({}));

/** What has been put together for walls and roofs that fade: see building/Exterior. */
export interface Fading {
  group: THREE.Object3D;
  setOpacity: (o: number) => void;
  opacity: () => number;
}
export const fading = new Set<Fading>();

/** The floor the tour opens next. It is prepared before it is asked for. */
export const ahead: { floorId: string | null } = { floorId: null };

export interface Wanted {
  target: string | null;
  shown: string | null;
  leaving: string | null;
  quality: Quality;
  placements: Placements;
  /** Whether people walk here, and the walkways have to be painted. */
  walked: boolean;
}

/** Order in which floors are got ready: what is asked for, then what can be reached in one step, then the rest. */
export function inOrder(
  w: Pick<Wanted, 'target' | 'shown' | 'leaving'>,
  recent: readonly string[],
): string[] {
  const first = [w.target, w.shown, w.leaving, ahead.floorId].filter((f) => f !== null);
  const beside = first.flatMap((f) => buildingById.get(f.slice(0, 2) as BuildingId)!.floors.map((x) => x.id));
  const grounds = BUILDINGS.map((b) => b.floors[0]!.id);
  return [...new Set([...first, ...beside, ...recent, ...grounds, ...FLOORS.map((f) => f.id)])];
}

const numbers = new WeakMap<object, number>();
let counted = 0;
/** A number for each object, to tell one from another in a key. */
function numberOf(o: object): number {
  let n = numbers.get(o);
  if (!n) numbers.set(o, (n = ++counted));
  return n;
}

/** Stands in for a floor that has not been painted yet, so that its shader is the final one. */
function blank(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([86, 92, 97, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

interface Entry extends Kept {
  /** Set once React has put it in the scene. */
  roots: THREE.Object3D[];
  material: THREE.MeshStandardMaterial;
  blank: THREE.Texture;
  /** Ready to be drawn, apart from its painting. */
  built: boolean;
  /** The job its painting came from. */
  map: string | null;
}

/**
 * Keeps the floors. All of them are put together once, in the background and a little at a time, and then stay in the
 * scene, hidden: to open one is to show it. Only their painted surfaces come and go, because they are large.
 */
export class Keeper {
  private readonly entries = new Map<string, Entry>();
  private readonly shop = new Workshop((key) => this.make(key));
  private recent: string[] = [];
  private stagehand: Stagehand | null = null;
  private wanted: Wanted | null = null;
  private mounted: Kept[] = [];
  private asked: unknown[] = [];
  private maps: ReadonlySet<string> = new Set();

  /** `mount` has React put exactly these floors into the scene, in its own time. */
  constructor(private readonly mount: (floors: Kept[]) => void) {}

  /** Material of a floor's surface. Its painting is filled in later. */
  surface(kept: Kept): THREE.MeshStandardMaterial {
    return this.entry(kept).material;
  }
  private entry(kept: Kept): Entry {
    let e = this.entries.get(kept.key);
    if (!e) {
      const empty = blank();
      const material = patch(
        new THREE.MeshStandardMaterial({
          map: empty,
          roughness: 0.48,
          metalness: 0.04,
          envMapIntensity: 0.7,
        }),
        FLOOR_PATCH,
      );
      e = { ...kept, roots: [], material, blank: empty, built: false, map: null };
      this.entries.set(kept.key, e);
    }
    return e;
  }
  /** Called by what React has put in the scene. */
  placed(key: string, roots: THREE.Object3D[]): void {
    const e = this.entries.get(key);
    if (e) e.roots = roots;
  }

  /** Whether a floor can be shown at once. The view from outside always can. */
  ready(floorId: string | null): boolean {
    if (floorId === null) return true;
    const key = useDrawn.getState()[floorId];
    return key !== undefined && this.entries.get(key)?.map != null;
  }

  /** Goes on with the preparations for `budget` milliseconds. */
  work(stagehand: Stagehand, w: Wanted, budget: number): void {
    this.stagehand = stagehand;
    this.wanted = w;
    if (w.shown && this.recent[0] !== w.shown)
      this.recent = [w.shown, ...this.recent.filter((f) => f !== w.shown)];
    const asked = [w.target, w.shown, w.leaving, ahead.floorId, w.quality, w.placements, w.walked];
    if (!asked.every((x, i) => x === this.asked[i])) {
      this.asked = asked;
      this.plan(w);
    }
    if (budget > 0) this.shop.run(budget);
    this.tidy(w);
  }
  private plan(w: Wanted): void {
    const order = inOrder(w, this.recent);
    const maps = order.slice(0, KEEP_MAPS[canPack(this.stagehand!.gl) ? 'packed' : 'plain']);
    this.maps = new Set(maps);
    const paint = (f: string) =>
      `map|${keyOf(f, w.quality)}|${numberOf(w.placements)}|${w.walked ? 'walked' : ''}`;
    const floor = (f: string) => `floor|${keyOf(f, w.quality)}`;
    const [next, ...rest] = order;
    this.shop.plan([
      ...(w.target ? [floor(next!), paint(next!)] : []),
      `fades|${w.quality}`,
      ...(w.target ? rest : order).map(floor),
      ...(w.target ? maps.slice(1) : maps).map(paint),
    ]);
  }
  get idle(): boolean {
    return this.shop.idle;
  }

  /**
   * Puts versions that are complete to use, and lets go of what is no longer needed: paintings of floors not looked at
   * lately, and floors at a quality that is not used any more.
   */
  private tidy(w: Wanted): void {
    const drawn = useDrawn.getState();
    for (const e of [...this.entries.values()]) {
      const now = drawn[e.floorId];
      if (e.quality === w.quality) {
        // One that is being looked at gives way only to one that is painted as well.
        if (e.built && now !== e.key && (!now || e.map || !this.seen(w, e.floorId)))
          useDrawn.setState({ [e.floorId]: e.key });
        if (e.map && !this.maps.has(e.floorId)) this.strip(e);
      } else if (now !== e.key) this.drop(e);
      else if (!this.seen(w, e.floorId)) {
        useDrawn.setState(({ [e.floorId]: _, ...others }) => others, true);
        this.drop(e);
      }
    }
  }
  private seen(w: Wanted, floorId: string): boolean {
    return floorId === w.shown || floorId === w.leaving || floorId === w.target;
  }
  private strip(e: Entry): void {
    if (e.material.map !== e.blank) e.material.map?.dispose();
    e.material.map = e.blank;
    if (e.map) this.shop.forget(e.map);
    e.map = null;
  }
  /** What it is made of is released when React has taken it out of the scene. */
  private drop(e: Entry): void {
    this.strip(e);
    this.entries.delete(e.key);
    this.setMounted(this.mounted.filter((k) => k.key !== e.key));
  }
  private setMounted(floors: Kept[]): void {
    if (floors.length === this.mounted.length && floors.every((f, i) => f.key === this.mounted[i]!.key))
      return;
    this.mounted = floors;
    this.mount(floors);
  }

  private make(key: string): Work {
    const [what, at] = key.split('|');
    if (what === 'fades') return this.fades();
    const [floorId, quality] = at!.split(':') as [string, Quality];
    const kept = { key: at!, floorId, quality };
    return what === 'map' ? this.paint(kept, key) : this.build(kept);
  }

  /** Everything on one floor, until nothing is left to do when it is shown. */
  private *build(kept: Kept): Work {
    const lod = LOD[kept.quality];
    for (const d of kinds(kept.floorId))
      for (const l of lod > 0 ? [lod, 0 as const] : [lod]) {
        const model = machineModel(d.type as ModelType, variantOf(d), l);
        yield;
        inOneDraw(model.fixed);
        for (const p of model.moving) if (!p.tint) inOneDraw(p.parts);
        yield;
      }
    const e = this.entry(kept);
    this.setMounted([...this.mounted.filter((k) => k.key !== kept.key), kept]);
    while (e.roots.length === 0) yield 'wait';
    // One picture for everything to take its place.
    yield 'wait';
    for (const r of e.roots) r.updateMatrixWorld(true);
    const meshes = e.roots.flatMap(meshesIn);
    const s = this.stagehand!;
    yield* compile(s, meshes);
    yield* linked(s.gl);
    yield* upload(s, meshes);
    yield* linked(s.gl);
    e.built = true;
  }

  /** The surface of a floor. The one it had stays until the new one is done. */
  private *paint(kept: Kept, key: string): Work {
    const { placements, walked } = this.wanted!;
    const { gl } = this.stagehand!;
    const map = yield* painting(gl, {
      floorId: kept.floorId,
      width: MAP_WIDTH[kept.quality],
      placements,
      walked,
    });
    const e = this.entry(kept);
    if (e.material.map !== e.blank) e.material.map?.dispose();
    e.material.map = map;
    e.map = key;
  }

  /** Walls and roofs need other shaders while they fade; things drawn now and then need theirs. */
  private *fades(): Work {
    // After the buildings have been put up.
    for (let i = 0; i < 3; i++) yield 'wait';
    for (const f of [...fading]) {
      const was = f.opacity();
      const meshes = meshesIn(f.group);
      for (let i = 0; i < meshes.length; i += 4) {
        while (inFlight(this.stagehand!.gl) >= IN_FLIGHT) yield 'wait';
        f.setOpacity(0.5);
        // All in one go: in between, the walls would be seen half transparent.
        for (const _ of compile(this.stagehand!, meshes.slice(i, i + 4), false));
        f.setOpacity(was);
        yield;
      }
    }
    yield* compile(this.stagehand!, [...occasional] as THREE.Mesh[]);
    yield* linked(this.stagehand!.gl);
  }

  close(): void {
    this.shop.close();
    rest();
    for (const e of [...this.entries.values()]) this.drop(e);
    this.recent = this.asked = [];
    useDrawn.setState({}, true);
  }
}

/** One machine of each model on a floor. */
function kinds(floorId: string): MachineDef[] {
  const out = new Map<string, MachineDef>();
  for (const m of MACHINES)
    if (m.floorId === floorId && m.type !== 'asrs' && !MODEL_OVERRIDES[m.type])
      out.set(`${m.type}:${variantOf(m)}`, m);
  return [...out.values()];
}
