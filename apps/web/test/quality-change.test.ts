// @vitest-environment jsdom
import { type LiveState, type PersonStep, WALKS } from '@twin/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { keepsNoAtlas } from '../src/scene/effects/PostProcessing';
import { compile, type Stagehand } from '../src/scene/floors/warm';
import { Builder } from '../src/scene/kit';
import { bytesOf, compact, kinds } from '../src/scene/materials/compact';
import { inOneDraw } from '../src/scene/materials/solid';
import { produces, Supply } from '../src/scene/people/supply';
import { useLive } from '../src/store/live';
import { type EffectsModule, needsShaders, prepare, settingsOf } from '../src/scene/QualityStage';
import { figureGeometry, figureUsers, lookOf, releaseFigure, takeFigure } from '../src/scene/people/figure';

/** The triangles of a geometry as plain corners, whatever its form, for comparing two forms of the same thing. */
function corners(g: THREE.BufferGeometry, name: string): number[][] {
  const a = g.attributes[name]!;
  const n = g.index ? g.index.count : a.count;
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const v = g.index ? g.index.getX(i) : i;
    const row: number[] = [];
    for (let k = 0; k < a.itemSize; k++) row.push(a.getComponent(v, k));
    out.push(row);
  }
  return out;
}

function sample(): THREE.BufferGeometry {
  const b = new Builder(true);
  b.box('metal', '#8a9099', [1, 2, 3], [0, 1, 0]);
  b.cyl('paint', '#c4512a', 0.4, 1.2, [2, 0.6, 0]);
  b.box('paint', '#1b1e22', [0.5, 0.5, 0.5], [-2, 0.25, 1]);
  return new THREE.BufferGeometry().copy(b.build().find((p) => p.surface === 'paint')!.geometry);
}

describe('compact vertex data', () => {
  it('draws the same triangles: places exact, directions within half a degree, colours within 1/65535', () => {
    const src = new THREE.CylinderGeometry(0.4, 0.5, 1.2, 24).toNonIndexed();
    const pos = src.attributes['position']!;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) colors.set([0.03 + 0.4 * Math.abs(pos.getY(i)), 0.21, 0.77], i * 3);
    src.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const g = compact(src);
    expect(g.index).not.toBeNull();
    expect(g.attributes['position']!.count).toBeLessThan(pos.count / 2);
    expect(corners(g, 'position')).toEqual(corners(src, 'position'));
    const n0 = corners(src, 'normal');
    corners(g, 'normal').forEach((v, i) => {
      const d = v[0]! * n0[i]![0]! + v[1]! * n0[i]![1]! + v[2]! * n0[i]![2]!;
      expect(Math.acos(Math.min(1, d / Math.hypot(...v)))).toBeLessThan((0.5 * Math.PI) / 180);
    });
    const c0 = corners(src, 'color');
    corners(g, 'color').forEach((v, i) =>
      v.forEach((x, k) => expect(Math.abs(x - c0[i]![k]!)).toBeLessThanOrEqual(1 / 65535)),
    );
    corners(g, 'uv').forEach((v, i) => expect(v).toEqual(corners(src, 'uv')[i]));
    expect(g.attributes['normal']!.array).toBeInstanceOf(Int8Array);
    expect(g.attributes['color']!.array).toBeInstanceOf(Uint16Array);
    expect(g.attributes['normal']!.normalized).toBe(true);
    expect(g.attributes['color']!.normalized).toBe(true);
  });

  it('is what the builder hands out', () => {
    const b = new Builder(true);
    b.box('metal', '#8a9099', [1, 2, 3], [0, 1, 0]);
    b.cyl('metal', '#c4512a', 0.4, 1.2, [2, 0.6, 0]);
    const g = b.build()[0]!.geometry;
    expect(g.index).not.toBeNull();
    expect(g.attributes['normal']!.array).toBeInstanceOf(Int8Array);
    expect(compact(g)).toBe(g);
    // The shapes' own shared corners are kept rather than taken apart and found again: a box has 24, a cylinder 26 per ring.
    expect(g.attributes['position']!.count).toBe(
      24 + new THREE.CylinderGeometry(0.4, 0.4, 1.2, 24).attributes['position']!.count,
    );
  });

  it('gives shapes without an index one, so that all can be merged, and leaves the shape as it was', () => {
    const shape = new THREE.Shape([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1, 0),
      new THREE.Vector2(0.5, 1),
    ]);
    const ext = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
    expect(ext.index).toBeNull();
    const before = ext.attributes['position']!.count;
    const b = new Builder(true);
    b.add('metal', '#8a9099', ext);
    b.box('metal', '#8a9099', [1, 1, 1], [0, 0, 0]);
    const g = b.build()[0]!.geometry;
    expect(g.index).not.toBeNull();
    expect(ext.attributes['position']!.count).toBe(before);
    expect(g.index!.count).toBe(before + 36);
  });

  it('keeps a geometry that is already compact as it is, and changes nothing it is given', () => {
    const g = sample();
    expect(compact(g)).toBe(g);
    const loose = g.toNonIndexed();
    const before = Float32Array.from(loose.attributes['position']!.array as Float32Array);
    compact(loose);
    expect(Array.from(loose.attributes['position']!.array)).toEqual(Array.from(before));
  });

  it('shares corners only where everything is the same: a box keeps hard edges with 24 corners, not 8', () => {
    const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    const g = compact(box);
    expect(g.attributes['position']!.count).toBe(24);
    expect(g.index!.count).toBe(36);
    const flat = compact(
      new THREE.BoxGeometry(1, 1, 1).toNonIndexed().deleteAttribute('normal').deleteAttribute('uv'),
    );
    expect(flat.attributes['position']!.count).toBe(8);
  });

  it('takes far fewer bytes than every corner of every triangle in 32-bit numbers', () => {
    const b = new Builder(true);
    for (let i = 0; i < 40; i++) b.cyl('metal', '#8a9099', 0.2, 1, [i, 0.5, 0]);
    const g = b.build()[0]!.geometry;
    const loose = g.index!.count * (3 + 3 + 2 + 3) * 4;
    expect(bytesOf(g)).toBeLessThan(loose * 0.45);
  });

  it('keeps the groups and the bounds', () => {
    const src = new THREE.BoxGeometry(2, 4, 6).toNonIndexed();
    src.clearGroups();
    src.addGroup(0, 18, 0);
    src.addGroup(18, 18, 1);
    src.computeBoundingBox();
    const g = compact(src);
    expect(g.groups).toEqual(src.groups);
    expect(g.boundingBox!.equals(src.boundingBox!)).toBe(true);
    expect(g.boundingSphere).not.toBeNull();
  });

  it('is quick enough to run between pictures on a floor-sized piece', () => {
    const b = new Builder(true);
    for (let i = 0; i < 400; i++) {
      b.cyl('metal', '#8a9099', 0.2, 1, [i % 20, 0.5, Math.floor(i / 20)], 'y', 32);
      b.box('metal', '#5a6069', [0.4, 0.1, 0.4], [i % 20, 1, Math.floor(i / 20)]);
    }
    const t = performance.now();
    const g = b.build()[0]!.geometry;
    const ms = performance.now() - t;
    expect(g.index!.count).toBeGreaterThan(100_000);
    // Merging and compacting some 160 000 corners; text keys took several times as long.
    expect(ms).toBeLessThan(400);
  });

  it('one draw for many solids marks each with what it is made of, in one byte, and shares one index', () => {
    const b = new Builder(true);
    b.box('metal', '#8a9099', [1, 1, 1], [0, 0, 0]);
    b.box('paint', '#c4512a', [1, 1, 1], [2, 0, 0]);
    const parts = inOneDraw(b.build());
    const solid = parts.find((p) => p.surface === 'solid');
    expect(solid).toBeDefined();
    if (!solid) return;
    const kind = solid.geometry.attributes['aKind']!;
    expect(kind.array).toBeInstanceOf(Uint8Array);
    expect(kind.normalized).toBe(true);
    expect(solid.geometry.index).not.toBeNull();
    expect(new Set(Array.from(kind.array as Uint8Array)).size).toBeGreaterThan(1);
    expect(kinds([3, 7]).getX(1) * 255).toBeCloseTo(7, 5);
  });
});

describe('worker figures', () => {
  it('share one shape between all workers, near and far, and keep their own colours', () => {
    for (const near of [true, false]) {
      const all = Array.from({ length: 14 }, (_, i) => figureGeometry(lookOf(i), near));
      const first = all[0]!;
      for (const g of all) {
        for (const n of ['position', 'normal', 'aKind', 'skinIndex', 'skinWeight'])
          expect(g.attributes[n]).toBe(first.attributes[n]);
        expect(g.index).toBe(first.index);
      }
      const colours = new Set(all.map((g) => Array.from(g.attributes['color']!.array).join()));
      expect(colours.size).toBeGreaterThan(4);
      expect(new Set(all.map((g) => g.attributes['color'])).size).toBe(14);
    }
  });

  it('let go of what is their own only, and the shared shape stays for the others', () => {
    const [n0] = figureUsers();
    const a = figureGeometry(lookOf(1), true);
    const b = figureGeometry(lookOf(2), true);
    takeFigure(a);
    takeFigure(b);
    expect(figureUsers()[0]).toBe(n0 + 2);
    const position = b.attributes['position'];
    const gone: string[] = [];
    a.addEventListener('dispose', () => gone.push(...Object.keys(a.attributes)));
    releaseFigure(a);
    // What the graphics card is told to let go of: the colours, not the shared shape.
    expect(gone).toEqual(['color']);
    expect(b.attributes['position']).toBe(position);
    expect(figureUsers()[0]).toBe(n0 + 1);
    // React may take a component back into use after its clean-up: the figure is whole again.
    takeFigure(a);
    expect(a.attributes['position']).toBe(position);
    expect(a.index).toBe(b.index);
    releaseFigure(a);
    releaseFigure(b);
    releaseFigure(b);
    expect(figureUsers()[0]).toBe(n0);
  });
});

describe('changing the quality', () => {
  it('waits for shaders only where the shaders differ', () => {
    const at = (quality: 'LOW' | 'MEDIUM' | 'HIGH', bare = false) => ({ quality, bare });
    expect(needsShaders(at('MEDIUM'), at('HIGH'))).toBe(true); // effects draw into an image first
    expect(needsShaders(at('HIGH'), at('MEDIUM'))).toBe(true);
    expect(needsShaders(at('MEDIUM'), at('LOW'))).toBe(true); // no shadows
    expect(needsShaders(at('MEDIUM'), at('MEDIUM', true))).toBe(true); // the sun casts none
    expect(needsShaders(at('LOW'), at('LOW', true))).toBe(false); // there were none to leave out
    expect(settingsOf(at('HIGH', true))).toEqual({ effects: true, shadowMap: true, sunCasts: false });
  });

  it('compiles as the picture will be, and leaves the renderer as it was', () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const scene = new THREE.Scene();
    scene.add(sun, new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    const seen: object[] = [];
    let target: unknown = { left: 'by effects' };
    const props = new Map<object, { __version?: number }>();
    const gl = {
      shadowMap: { enabled: true },
      toneMapping: THREE.NoToneMapping as THREE.ToneMapping,
      getRenderTarget: () => target,
      setRenderTarget: (t: unknown) => void (target = t),
      compile: () =>
        void seen.push({ map: gl.shadowMap.enabled, tone: gl.toneMapping, target, sun: sun.castShadow }),
      info: { programs: [] },
      properties: { get: (m: object) => props.get(m) ?? props.set(m, { __version: 0 }).get(m)! },
    };
    const s: Stagehand = {
      gl: gl as unknown as THREE.WebGLRenderer,
      scene,
      camera: new THREE.PerspectiveCamera(),
      effects: false,
      shadows: { map: false, casting: new Map([[sun, false]]) },
      toneMapping: THREE.ACESFilmicToneMapping,
    };
    for (const _ of prepare(s, scene, null));
    // Straight to the screen, with the renderer's tone mapping that effects had turned off, and no shadows.
    expect(seen).toEqual([{ map: false, tone: THREE.ACESFilmicToneMapping, target: null, sun: false }]);
    expect(gl.shadowMap.enabled).toBe(true);
    expect(gl.toneMapping).toBe(THREE.NoToneMapping);
    expect(target).toEqual({ left: 'by effects' });
    expect(sun.castShadow).toBe(true);
    // An unlit material would keep the shader just compiled for the look to come: its next draw picks its own again.
    const material = (scene.children[1] as THREE.Mesh).material as THREE.Material;
    expect(props.get(material)!.__version).toBeUndefined();
    seen.length = 0;
    for (const _ of compile(
      { ...s, effects: true, shadows: undefined },
      scene.children.slice(1) as THREE.Mesh[],
    ));
    expect((seen[0] as { target: unknown }).target).toBeInstanceOf(THREE.WebGLRenderTarget);
  });

  it('loads what has to be there first, and waits for it', async () => {
    const gl = {
      shadowMap: { enabled: true },
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      compile: () => {},
      info: { programs: [] },
    };
    let done!: (m: EffectsModule) => void;
    const first = new Promise<EffectsModule>((r) => (done = r));
    const asked: string[] = [];
    const mod: EffectsModule = {
      *prepareEffects() {
        asked.push('passes');
        yield;
      },
      *drawEffects() {
        asked.push('drawn');
        yield;
      },
      dropSpare: () => asked.push('drop'),
    };
    const work = prepare(
      {
        gl: gl as unknown as THREE.WebGLRenderer,
        scene: new THREE.Scene(),
        camera: new THREE.Camera(),
        effects: true,
      },
      new THREE.Group(),
      first,
    );
    expect(work.next().value).toBe('wait');
    expect(work.next().value).toBe('wait');
    done(mod);
    await first;
    // Then the passes of the effects are put together, and drawn once their shaders are compiled.
    while (!work.next().done);
    expect(asked).toEqual(['passes', 'drawn']);
  });
});

describe('packing beside a machine', () => {
  const step = (t0: number) =>
    ({ kind: 'rest', t0, t1: t0 + 1, do: 'PACK', spot: 'pack' }) as unknown as PersonStep;

  it('is fed by the packing machine next to the table', () => {
    expect(WALKS['F3-1']!.spots['pack']!.from).toBe('PCK-01');
  });

  it('decides a round when it begins, and keeps to it whatever the machine does afterwards', () => {
    let making = true;
    const supply = new Supply(() => making);
    const a = step(0);
    expect(supply.has(a, 0)).toBe(true);
    making = false;
    // The round that has begun goes on; the next one has nothing.
    expect(supply.has(a, 0)).toBe(true);
    expect(supply.has(a, 1)).toBe(false);
    making = true;
    expect(supply.has(a, 1)).toBe(false);
    // Another time at the table is decided afresh.
    expect(supply.has(step(5), 1)).toBe(true);
  });

  it('counts a machine as making something only with a job, and never while it is stopped', () => {
    const live = (state: string, status: string) =>
      ({
        machines: { 'PCK-01': { status } },
        flow: { machines: { 'PCK-01': { state } } },
      }) as unknown as LiveState;
    const before = useLive.getState().live;
    try {
      useLive.setState({ live: live('PROCESSING', 'RUNNING') });
      expect(produces('PCK-01')).toBe(true);
      useLive.setState({ live: live('STARVED', 'IDLE') });
      expect(produces('PCK-01')).toBe(false);
      for (const status of ['FAULT', 'MAINTENANCE', 'OFFLINE']) {
        useLive.setState({ live: live('PROCESSING', status) });
        expect(produces('PCK-01')).toBe(false);
      }
    } finally {
      useLive.setState({ live: before });
    }
  });
});

describe('leaving the HIGH preset', () => {
  it('lets go of the depth atlas of the ambient occlusion pass, which its library keeps', () => {
    let released = 0;
    const pass = { depthMipAtlas: { releaseTarget: () => void released++ } };
    const cleanUp = keepsNoAtlas(pass);
    expect(released).toBe(0);
    cleanUp();
    expect(released).toBe(1);
    // Nothing to let go of: nothing happens.
    expect(() => keepsNoAtlas(null)()).not.toThrow();
    expect(() => keepsNoAtlas({})()).not.toThrow();
  });
});
