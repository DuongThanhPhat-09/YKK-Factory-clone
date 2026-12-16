import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Part } from '../kit';
import { compact, kinds } from './compact';
import { solidKind } from './surfaces';

const known = new WeakMap<readonly Part[], Part[]>();

/** Lets the geometries that were merged read their stretch of the merged one, so that nothing is held twice. */
function shareArrays(from: THREE.BufferGeometry[], merged: THREE.BufferGeometry): void {
  for (const name of Object.keys(from[0]!.attributes)) {
    const all = merged.attributes[name]!.array;
    let at = 0;
    for (const g of from) {
      const a = g.attributes[name]!;
      g.setAttribute(
        name,
        new THREE.BufferAttribute(all.subarray(at, at + a.array.length), a.itemSize, a.normalized),
      );
      at += a.array.length;
    }
  }
}

/**
 * The same parts in fewer draw calls: painted, metallic, rubber and textile ones become a single geometry in which
 * every vertex says what it is made of. They look as before. The result is made once for each list and shared.
 */
export function inOneDraw(parts: readonly Part[]): Part[] {
  const before = known.get(parts);
  if (before) return before;
  // All in the same compact form, which is what built geometry has already.
  const all = parts.map((p) => {
    const geometry = compact(p.geometry);
    return geometry === p.geometry ? p : { ...p, geometry };
  });
  const same = all.filter((p) => solidKind(p.surface) >= 0);
  let out = [...all];
  if (same.length > 1) {
    const marked = same.map((p) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(p.geometry.attributes)) g.setAttribute(name, a);
      g.setIndex(p.geometry.index);
      const kind = new Array<number>(p.geometry.attributes['position']!.count).fill(solidKind(p.surface));
      return g.setAttribute('aKind', kinds(kind));
    });
    const geometry = mergeGeometries(marked, false);
    if (!geometry) throw new Error('geometry merge failed');
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    shareArrays(
      same.map((p) => p.geometry),
      geometry,
    );
    out = [{ surface: 'solid', geometry }, ...all.filter((p) => !same.includes(p))];
  }
  known.set(parts, out);
  return out;
}

const cloth = new WeakMap<readonly Part[], Part[]>();
/**
 * As `inOneDraw`, except that textile parts stay apart: on goods and in machines they take the colour of the batch
 * they belong to, while the board, wood, plastic and metal around them do not.
 */
export function apartFromCloth(parts: readonly Part[]): Part[] {
  const before = cloth.get(parts);
  if (before) return before;
  const textile = parts.filter((p) => p.surface === 'fabric');
  const out = textile.length
    ? [...inOneDraw(parts.filter((p) => !textile.includes(p))), ...textile]
    : inOneDraw(parts);
  cloth.set(parts, out);
  return out;
}
