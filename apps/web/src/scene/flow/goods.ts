import { CONTAINER, DECK_Y, MATERIAL_TYPES, type MaterialType, STAND } from '@twin/shared';
import type * as THREE from 'three';
import { Builder, type Part, range } from '../kit';

/** Anything goods come in: a container of a material, a container of rejects, or what they stand on. */
export type GoodsKind = MaterialType | 'REJECT' | 'STAND' | 'PALLET';
export const GOODS_KINDS: GoodsKind[] = [...MATERIAL_TYPES, 'REJECT', 'STAND', 'PALLET'];

const { length: L, width: W, height: H } = CONTAINER;
