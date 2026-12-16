// @vitest-environment jsdom
import { BUILDINGS, FIXTURES } from '@twin/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nearFor } from '../src/scene/camera/views';
import { floorProps } from '../src/scene/environment/props';
import { inspectionFill, interiorLight, setupFor, shadowSetup } from '../src/scene/environment/presets';
import { Builder } from '../src/scene/kit';
import { apartFromCloth, inOneDraw } from '../src/scene/materials/solid';
import {
  cloneSurface,
  FLOOR_PATCH,
  lampGrid,
  MATERIALS,
  patch,
  SOLIDS,
  solidKind,
  solidLook,
  type Surface,
} from '../src/scene/materials/surfaces';
import { figureGeometry, lookOf } from '../src/scene/people/figure';

const NEW: Surface[] = ['cardboard', 'plastic', 'rubber', 'galvanized', 'wood', 'skin'];

/** What three.js would hand to a material's hook, before its own chunks are filled in. */
function compiled(m: THREE.Material): {
  vertex: string;
  fragment: string;
  uniforms: Record<string, unknown>;
} {
  const lib = m instanceof THREE.MeshBasicMaterial ? THREE.ShaderLib.basic : THREE.ShaderLib.standard;
  const s = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as never as {
    vertexShader: string;
    fragmentShader: string;
    uniforms: Record<string, unknown>;
  };
  m.onBeforeCompile(s as never, undefined as never);
  return { vertex: s.vertexShader, fragment: s.fragmentShader, uniforms: s.uniforms };
}

describe('industrial material library', () => {
  it('has one shared material for each surface, the new ones among them, and no textures to load', () => {
    for (const s of NEW) {
      expect(MATERIALS[s]).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(solidKind(s)).toBeGreaterThanOrEqual(0);
    }
    // Each is made once: asking again gives the very same object.
    expect(new Set(Object.values(MATERIALS)).size).toBe(Object.keys(MATERIALS).length);
    for (const m of Object.values(MATERIALS))
      expect((m as THREE.MeshStandardMaterial).map ?? null).toBeNull();
  });

  it('keeps metal, plastic, rubber, board and cloth apart by how rough and metallic they are', () => {
    const look = Object.fromEntries(SOLIDS.map((k) => [k, solidLook(k)]));
    // No mirrors among working surfaces.
    for (const k of SOLIDS) expect(look[k]!.roughness).toBeGreaterThanOrEqual(0.4);
    expect(look['metal']!.metalness).toBeGreaterThan(0.7);
    expect(look['galvanized']!.metalness).toBeGreaterThan(0.6);
    for (const k of ['plastic', 'rubber', 'cardboard', 'fabric', 'wood', 'skin'] as const)
      expect(look[k]!.metalness).toBe(0);
    expect(look['plastic']!.roughness).toBeLessThan(look['rubber']!.roughness);
    expect(look['rubber']!.roughness).toBeLessThan(look['fabric']!.roughness);
    expect(look['cardboard']!.roughness).toBeGreaterThan(0.85);
  });

  it('draws parts of every solid surface, new or old, in one call', () => {
    const b = new Builder(true);
    b.box('cardboard', '#b88a56', [0.5, 0.36, 0.42], [0, 0.18, 0]);
    b.box('wood', '#8d6f48', [1.2, 0.14, 1], [0, 0.07, 0]);
    b.box('plastic', '#2f6db0', [0.6, 0.3, 0.4], [1, 0.15, 0]);
    b.cyl('rubber', '#15191f', 0.1, 0.05, [2, 0.1, 0], 'z');
    b.box('galvanized', '#9aa5b1', [2, 0.1, 0.03], [0, 2, 0]);
    b.box('metal', '#c3ccd5', [0.2, 0.2, 0.2], [3, 0.1, 0]);
    const drawn = inOneDraw(b.build());
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.surface).toBe('solid');
    const kind = drawn[0]!.geometry.attributes['aKind']!;
    const seen = new Set<number>();
    for (let i = 0; i < kind.count; i++) seen.add(Math.round(kind.getX(i) * 255));
    expect([...seen].sort()).toEqual(
      ['cardboard', 'wood', 'plastic', 'rubber', 'galvanized', 'metal']
        .map((s) => solidKind(s as Surface))
        .sort(),
    );
  });

  it('keeps cloth apart on goods, for the colour of its batch, and draws the rest together', () => {
    const b = new Builder(true);
    b.box('cardboard', '#b78f5d', [0.5, 0.3, 0.4], [0, 0.15, 0]);
    b.box('fabric', '#ffffff', [0.5, 0.31, 0.09], [0, 0.15, 0]);
    b.box('wood', '#9a7850', [1.2, 0.1, 1], [0, 0.05, 0]);
    const parts = b.build();
    const drawn = apartFromCloth(parts);
    expect(drawn.map((p) => p.surface).sort()).toEqual(['fabric', 'solid']);
    expect(apartFromCloth(parts)).toBe(drawn);
  });

  it('gives every patched material complete shader code: lamps, world position and the right number of kinds', () => {
    for (const s of [...SOLIDS, 'solid', 'tape', 'window', 'daylight'] as Surface[]) {
      const { vertex, fragment, uniforms } = compiled(MATERIALS[s]);
      expect(fragment, s).not.toMatch(/undefined|NaN/);
      expect(vertex, s).toContain('vWorld = (modelMatrix * wp).xyz;');
      expect(fragment, s).toContain('float lampPool(vec3 w)');
      expect(uniforms, s).toHaveProperty('uLamps');
      expect(uniforms, s).toHaveProperty('uLampsOn');
      // Glazing is never darkened by the lamps: it shows its own light.
      expect(fragment.includes('diffuseColor.rgb *= lampPool(vWorld);'), s).toBe(
        !['window', 'daylight'].includes(s),
      );
      if (SOLIDS.includes(s as never) || s === 'solid') {
        expect(fragment, s).toContain(`const vec4 WEAR[${SOLIDS.length}]`);
        expect(fragment.match(/vec4\(/g)!.length, s).toBeGreaterThanOrEqual(2 * SOLIDS.length);
      }
    }
  });

  it('shares one program between copies that fade on their own, and between floors', () => {
    for (const s of NEW)
      expect(cloneSurface(s).customProgramCacheKey()).toBe(MATERIALS[s].customProgramCacheKey());
    const a = patch(new THREE.MeshStandardMaterial(), FLOOR_PATCH);
    const b = patch(new THREE.MeshStandardMaterial(), FLOOR_PATCH);
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(compiled(a).fragment).toContain('windowLight(vWorld)');
  });
});

describe('workers', () => {
  it('wear plastic helmets, rubber-coated gloves and soles, and show skin, all in one geometry', () => {
    for (const near of [true, false]) {
      const g = figureGeometry(lookOf(3), near);
      const kind = g.attributes['aKind']!;
      const seen = new Set<number>();
      for (let i = 0; i < kind.count; i++) seen.add(Math.round(kind.getX(i) * 255));
      for (const s of ['fabric', 'plastic', 'rubber', 'skin', 'dark'] as Surface[])
        expect(seen, s).toContain(solidKind(s));
      // No paint or bare metal on a person.
      expect(seen).not.toContain(solidKind('metal'));
    }
  });
});

describe('lighting', () => {
  it('casts sun shadows by quality, at a map size the area needs, and none when the graphics are at their barest', () => {
    expect(shadowSetup('LOW', false)).toEqual({ cast: false, size: 2048 });
    expect(shadowSetup('MEDIUM', false)).toEqual({ cast: true, size: 2048 });
    expect(shadowSetup('HIGH', false)).toEqual({ cast: true, size: 4096 });
    expect(shadowSetup('HIGH', true).cast).toBe(false);
  });

  it('lights a floor from its lamps at night and through its windows by day, and neither from outside', () => {
    const day = interiorLight(setupFor('DAY', true), true);
    const night = interiorLight(setupFor('NIGHT', true), true);
    const inspection = interiorLight(setupFor('INSPECTION', true), true);
    expect(night).toEqual({ pools: 1, windows: 0 });
    expect(day.pools).toBe(0);
    expect(day.windows).toBe(1);
    expect(inspection).toEqual({ pools: 0, windows: 0 });
    for (const p of ['DAY', 'NIGHT', 'INSPECTION'] as const)
      expect(interiorLight(setupFor(p, false), false)).toEqual({ pools: 0, windows: 0 });
  });

  it('keeps night usable: the main light inside stays on, and the outside is dimmer than by day', () => {
    const inside = setupFor('NIGHT', true);
    const outside = setupFor('NIGHT', false);
    expect(inside.sun[1]).toBeGreaterThanOrEqual(1);
    expect(inside.hemi[2]).toBeGreaterThan(0.3);
    expect(outside.sun[1]).toBeLessThan(setupFor('DAY', false).sun[1] / 3);
  });

  it('puts the lamp grid where the ceiling lamps hang, in rows of four, a bay apart', () => {
    for (const [w, d] of [
      [60, 34],
      [56, 40],
      [76, 44],
    ] as const) {
      const [x0, z0, dx, dz] = lampGrid([10, -5], w, d);
      const bays = Math.max(3, Math.round(w / 8));
      expect(x0).toBeCloseTo(10 - w / 2 + 0.4);
      expect(z0).toBeCloseTo(-5 - d / 2);
      expect(dx * bays).toBeCloseTo(w - 0.8);
      expect(dz * 4).toBeCloseTo(d);
    }
  });

  it('turns the fill light to come from over the viewer’s shoulder, above what is inspected', () => {
    const target = new THREE.Vector3(5, 1, 5);
    const camera = new THREE.Vector3(5, 3, 12);
    const at = inspectionFill(camera, target, new THREE.Vector3());
    const toLight = at.clone().sub(target).normalize();
    const toCamera = camera.clone().sub(target).setY(0).normalize();
    expect(toLight.y).toBeGreaterThan(0.5);
    expect(new THREE.Vector3(toLight.x, 0, toLight.z).normalize().dot(toCamera)).toBeGreaterThan(0.8);
  });
});

describe('camera', () => {
  it('brings the near plane in close to a machine and keeps it out further away', () => {
    expect(nearFor(2.6)).toBeLessThan(0.1);
    expect(nearFor(400)).toBe(0.5);
    let last = 0;
    for (let d = 1; d < 500; d *= 1.3) {
      const n = nearFor(d);
      expect(n).toBeGreaterThanOrEqual(last);
      // Never so far out that a part a tenth of the way to the target is cut away.
      expect(n).toBeLessThanOrEqual(Math.max(0.08, d / 10));
      last = n;
    }
  });
});

describe('floor props', () => {
  it('lays mats and bin wheels only within the floor space that people and vehicles already keep clear of', () => {
    for (const floor of BUILDINGS.flatMap((b) => b.floors)) {
      const parts = floorProps(floor, 76, 44).filter((p) => p.surface === 'rubber');
      const rects = (FIXTURES[floor.id] ?? []).map((o) => o.rect);
      for (const p of parts) {
        const pos = p.geometry.attributes['position']!;
        for (let i = 0; i < pos.count; i++) {
          const [x, z] = [pos.getX(i), pos.getZ(i)];
          const inside = rects.some(
            (r) => x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && z >= r.z0 - 0.01 && z <= r.z1 + 0.01,
          );
          expect(inside, `${floor.id} ${x.toFixed(2)},${z.toFixed(2)}`).toBe(true);
        }
      }
    }
  });
});
