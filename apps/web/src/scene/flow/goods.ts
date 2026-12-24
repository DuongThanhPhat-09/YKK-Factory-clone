import { CONTAINER, DECK_Y, MATERIAL_TYPES, type MaterialType, STAND } from '@twin/shared';
import type * as THREE from 'three';
import { Builder, type Part, range } from '../kit';

/** Anything goods come in: a container of a material, a container of rejects, or what they stand on. */
export type GoodsKind = MaterialType | 'REJECT' | 'STAND' | 'PALLET';
export const GOODS_KINDS: GoodsKind[] = [...MATERIAL_TYPES, 'REJECT', 'STAND', 'PALLET'];

const { length: L, width: W, height: H } = CONTAINER;

/** An open crate. Crates are as large as a container, so that they stack. */
const crate = (b: Builder, color: string, h: number = H) => {
  const [l, w] = [L - 0.01, W - 0.01];
  b.box('paint', color, [l, 0.03, w], [0, 0.015, 0]);
  for (const s of [-1, 1]) {
    b.box('paint', color, [l, h, 0.018], [0, h / 2, s * (w / 2 - 0.009)]);
    b.box('paint', color, [0.018, h, w], [s * (l / 2 - 0.009), h / 2, 0]);
    b.box('dark', '#1c232b', [0.012, 0.04, 0.12], [s * (l / 2), h * 0.72, 0]);
  }
};
/** Small loose pieces heaped in a crate. */
const heap = (b: Builder, color: string) => {
  b.box('metal', color, [L - 0.06, 0.03, W - 0.06], [0, H - 0.1, 0]);
  for (const i of range(10))
    b.box(
      'metal',
      color,
      [0.06, 0.035, 0.08],
      [-0.2 + (i % 5) * 0.1, H - 0.075 + ((i * 7) % 3) * 0.008, i < 5 ? -0.08 : 0.08],
      [0, i * 1.3, (i % 3) * 0.2],
    );
};
/** A roll or reel lying across the crate. */
const roll = (b: Builder, color: string, x: number, flange?: string) => {
  const r = flange ? 0.11 : 0.125;
  b.cyl('fabric', color, r, 0.28, [x, 0.19, 0], 'z', 16);
  b.cyl('dark', '#a08a66', r * 0.3, 0.3, [x, 0.19, 0], 'z', 8);
  if (flange) for (const z of [-0.14, 0.14]) b.cyl('metal', flange, 0.128, 0.015, [x, 0.19, z], 'z', 16);
};
const rolls = (b: Builder, crateColor: string, color: string, flange?: string) => {
  crate(b, crateColor, 0.2);
  // Corner posts carry the crate above.
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      b.box('dark', '#39424d', [0.03, H, 0.03], [x * (L / 2 - 0.02), H / 2, z * (W / 2 - 0.02)]);
  for (const x of [-0.125, 0.125]) roll(b, color, x, flange);
};

/**
 * Procedural models, all the size of one container and standing at the origin. They are never scaled. Fabric parts
 * are white where the batch decides the colour. To use a model file instead, put its geometry in GOODS_OVERRIDES.
 */
const MODELS: Record<GoodsKind, (b: Builder) => void> = {
  YARN: (b) => {
    crate(b, '#8d99a8', 0.2);
    for (const i of range(6)) {
      const [x, z] = [-0.165 + (i % 3) * 0.165, i < 3 ? -0.09 : 0.09];
      b.cone('fabric', '#f2ead6', 0.05, 0.072, 0.26, [x, 0.16, z], 12);
      b.cyl('dark', '#a08a66', 0.02, 0.05, [x, 0.31, z], 'y', 6);
    }
  },
  WOVEN_TAPE: (b) => rolls(b, '#8a6a44', '#eee6d2'),
  DYED_TAPE: (b) => rolls(b, '#4d5b6b', '#ffffff'),
  PLASTIC_MATERIAL: (b) => {
    crate(b, '#7fa3bd');
    b.box('fabric', '#e4eef5', [L - 0.05, 0.03, W - 0.05], [0, H - 0.05, 0]);
  },
  COIL_ELEMENTS: (b) => rolls(b, '#39424d', '#cfe6ef', '#aab4bf'),
  PLASTIC_ELEMENTS: (b) => rolls(b, '#3f7f73', '#e9f5f0', '#aab4bf'),
  METAL_MATERIAL: (b) => {
    crate(b, '#8a6a44', 0.14);
    for (const i of range(3))
      b.ring('metal', '#b98a52', 0.13, 0.045, [0, 0.08 + i * 0.09, 0], [Math.PI / 2, 0, 0]);
  },
  METAL_ELEMENTS: (b) => {
    crate(b, '#5c5145');
    heap(b, '#d0a35c');
  },
  SLIDER_COMPONENTS: (b) => {
    crate(b, '#56616e');
    heap(b, '#b3bec9');
  },
  SLIDER: (b) => {
    crate(b, '#2f5f8f');
    heap(b, '#e0bb62');
  },
  ZIPPER_CHAIN: (b) => rolls(b, '#39424d', '#ffffff', '#c5ced7'),
  ASSEMBLED_ZIPPER: (b) => {
    crate(b, '#5a6675');
    for (const i of range(3)) b.box('fabric', '#ffffff', [0.13, 0.09, 0.3], [-0.16 + i * 0.16, H - 0.06, 0]);
  },
  INSPECTED_ZIPPER: (b) => {
    crate(b, '#3f6f5c');
    for (const i of range(3)) b.box('fabric', '#ffffff', [0.13, 0.09, 0.3], [-0.16 + i * 0.16, H - 0.06, 0]);
    b.box('glow', '#39c98b', [0.14, 0.08, 0.006], [0, 0.18, W / 2]);
  },
  PACKAGED_ZIPPER: (b) => {
    b.box('paint', '#b78f5d', [L - 0.01, H, W - 0.01], [0, H / 2, 0]);
    b.box('fabric', '#ffffff', [L, H + 0.002, 0.07], [0, H / 2, 0]);
    b.box('paint', '#eef2f5', [0.13, 0.09, 0.005], [0.15, 0.2, W / 2 - 0.003]);
  },
  REJECT: (b) => {
    crate(b, '#c0332e');
    heap(b, '#b9a9a6');
  },
  STAND: (b) => {
    b.box('metal', '#8b96a3', [STAND.width - 0.02, 0.04, STAND.depth], [0, DECK_Y - 0.02, 0]);
    b.box('dark', '#39424d', [STAND.width - 0.1, 0.05, STAND.depth - 0.1], [0, DECK_Y - 0.06, 0]);
    for (const x of [-0.5, 0.5])
      for (const z of [-0.4, 0.4])
        b.box('dark', '#39424d', [0.06, DECK_Y - 0.04, 0.06], [x, (DECK_Y - 0.04) / 2, z]);
    b.box('paint', '#dba91b', [STAND.width - 0.02, 0.05, 0.012], [0, DECK_Y - 0.03, STAND.depth / 2]);
  },
  PALLET: (b) => {
    b.box('paint', '#8a6a44', [1.16, 0.04, 0.9], [0, 0.12, 0]);
    for (const z of [-0.39, 0, 0.39]) b.box('paint', '#6f5535', [1.14, 0.1, 0.1], [0, 0.05, z]);
  },
};

export const GOODS_OVERRIDES: Partial<Record<GoodsKind, Part[]>> = {};

const cache = new Map<GoodsKind, Part[]>();
/** Shared geometry. It lives as long as the page. */
export function goodsModel(kind: GoodsKind): Part[] {
  const custom = GOODS_OVERRIDES[kind];
  if (custom) return custom;
  let parts = cache.get(kind);
  if (!parts) {
    const b = new Builder();
    MODELS[kind](b);
    parts = b.build();
    cache.set(kind, parts);
  }
  return parts;
}

/** Colours for dyed tape. Any resemblance to a real shade card is accidental. */
const DYES = ['#b3263a', '#1f4e9c', '#1d7a52', '#d08a1d', '#5b3a8e', '#23272e', '#c2517f', '#2a8fa3'];

function hash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const PRODUCT_TINT: Record<string, string> = { coil: '#5aa2ee', plastic: '#38bd9f', metal: '#e58a52' };

/** Colour of the fabric parts of a batch. */
export function tintOf(
  kind: GoodsKind,
  batchId: string,
  product: string | null,
  out: THREE.Color,
): THREE.Color {
  if (kind === 'DYED_TAPE') return out.set(DYES[hash(batchId) % DYES.length]!);
  if (kind === 'ZIPPER_CHAIN' || kind.endsWith('_ZIPPER'))
    return out.set(PRODUCT_TINT[product ?? ''] ?? '#ffffff');
  return out.set('#ffffff');
}
