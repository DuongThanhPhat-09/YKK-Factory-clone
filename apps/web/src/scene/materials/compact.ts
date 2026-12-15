import * as THREE from 'three';

/*
 * Vertex data in fewer bytes. Built geometry used to keep every corner of every triangle apart, each with twelve
 * 32-bit numbers: on five floors that came to some 130 MB in the page and as much on the graphics card. Here corners
 * that are the same in every respect are shared, through an index, and directions, colours and what a surface is made
 * of are stored as small integers that the graphics card turns back into the numbers they were.
 *
 *   position   3 x float32    unchanged
 *   normal     3 x int8       normalized: within half a degree
 *   uv         2 x float32    unchanged
 *   color      3 x uint16     normalized: dark colours keep their tone, as they would not in 8 bits
 *   aKind      1 x uint8      normalized: the shader multiplies it by 255 (see surfaces.ts)
 */

/** What `aKind` is multiplied by in the shader. */
export const KIND_SCALE = 255;

const isCompact = (g: THREE.BufferGeometry) => {
  const n = g.attributes['normal'];
  return g.index !== null && (!n || n.array instanceof Int8Array);
};

/** Every value of an attribute as 32-bit floats, one row after another. */
function floats(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  if (a.array instanceof Float32Array && !('isInterleavedBufferAttribute' in a) && !a.normalized)
    return a.array.length === a.count * a.itemSize ? a.array : a.array.subarray(0, a.count * a.itemSize);
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return out;
}

/** The same direction in signed bytes. */
function directions(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const src = floats(a);
  const out = new Int8Array(src.length);
  for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, src[i]!)) * 127);
  return new THREE.BufferAttribute(out, a.itemSize, true);
}
/** Values from 0 to 1 in 16 bits. */
function shares(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const src = floats(a);
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.max(0, Math.min(1, src[i]!)) * 65535);
  return new THREE.BufferAttribute(out, a.itemSize, true);
}
/** Small whole numbers, one byte each. */
export function kinds(values: ArrayLike<number>): THREE.BufferAttribute {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = values[i]!;
  return new THREE.BufferAttribute(out, 1, true);
}

/**
 * Corners that are the same in every respect become one, and the triangles refer to them by number. Values are
 * compared bit for bit as stored, so nothing moves and no edge is softened. The comparison runs on whole numbers in a
 * table of its own rather than on text keys: built floors have hundreds of thousands of corners, and this runs while
 * the picture is moving.
 */
function shared(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const names = Object.keys(g.attributes);
  const attrs = names.map((n) => g.attributes[n]!);
  const count = g.attributes['position']!.count;
  const sizes = attrs.map((a) => a.itemSize);
  const stride = sizes.reduce((n, s) => n + s, 0);
  // Every corner as one row of 32-bit words.
  const rows = new Uint32Array(count * stride);
  const asFloat = new Float32Array(rows.buffer);
  let col = 0;
  attrs.forEach((a, j) => {
    const src = floats(a);
    const s = sizes[j]!;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < s; k++) asFloat[i * stride + col + k] = src[i * s + k]!;
    col += s;
  });
  // Open addressing on the row's hash: each slot holds a kept corner's number plus one.
  let size = 1;
  while (size < count * 2) size <<= 1;
  const mask = size - 1;
  const table = new Int32Array(size);
  const remap = new Uint32Array(count);
  const keep = new Uint32Array(count);
  let kept = 0;
  for (let i = 0; i < count; i++) {
    const at = i * stride;
    let h = 0x811c9dc5;
    for (let k = 0; k < stride; k++) h = Math.imul(h ^ rows[at + k]!, 0x01000193);
    let slot = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const e = table[slot]!;
      if (e === 0) {
        table[slot] = kept + 1;
        keep[kept] = i;
        remap[i] = kept++;
        break;
      }
      const other = keep[e - 1]! * stride;
      let same = true;
      for (let k = 0; k < stride; k++)
        if (rows[at + k] !== rows[other + k]) {
          same = false;
          break;
        }
      if (same) {
        remap[i] = e - 1;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  const out = new THREE.BufferGeometry();
  col = 0;
  sizes.forEach((s, j) => {
    const data = new Float32Array(kept * s);
    for (let d = 0; d < kept; d++) {
      const r = keep[d]! * stride + col;
      for (let k = 0; k < s; k++) data[d * s + k] = asFloat[r + k]!;
    }
    col += s;
    out.setAttribute(names[j]!, new THREE.BufferAttribute(data, s, false));
  });
  const old = g.index;
  const n = old ? old.count : count;
  const index = kept > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  for (let i = 0; i < n; i++) index[i] = remap[old ? old.getX(i) : i]!;
  out.setIndex(new THREE.BufferAttribute(index, 1));
  for (const group of g.groups) out.addGroup(group.start, group.count, group.materialIndex);
  return out;
}

/** A new geometry with the same attributes and index, so that replacing one of them leaves `g` as it was. */
function alike(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(g.index);
  for (const group of g.groups) out.addGroup(group.start, group.count, group.materialIndex);
  return out;
}

/** The same geometry with an index: corners that are the same in every respect become one. Values are not changed. */
export function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g : shared(g);
}

/** The same geometry in the compact form. One that is compact already is returned as it is. */
export function compact(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (isCompact(g)) return g;
  const out = g.index ? alike(g) : shared(g);
  const { normal, color, aKind } = out.attributes as Record<string, THREE.BufferAttribute | undefined>;
  if (normal && !(normal.array instanceof Int8Array)) out.setAttribute('normal', directions(normal));
  if (color && color.array instanceof Float32Array) out.setAttribute('color', shares(color));
  if (aKind && aKind.array instanceof Float32Array) out.setAttribute('aKind', kinds(aKind.array));
  if (g.boundingBox) out.boundingBox = g.boundingBox.clone();
  else out.computeBoundingBox();
  if (g.boundingSphere) out.boundingSphere = g.boundingSphere.clone();
  else out.computeBoundingSphere();
  return out;
}

/** Bytes of vertex data, for measurements. */
export const bytesOf = (g: THREE.BufferGeometry): number =>
  Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, g.index?.array.byteLength ?? 0);
