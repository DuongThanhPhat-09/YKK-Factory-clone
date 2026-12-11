import type { MachineDef, MachineType } from '@twin/shared';
import { type Lod, withLod } from '../kit';
import { dryer, dyeing } from './dyeing';
import { chainAssembly, coilFormer, type Line, metalElement, molding, pelletFeeder } from './fasteners';
import { finishing, labeler, packer, sorter, webInspection } from './packing';
import { formingPress, materialPrep, rotaryAssembly, sliderInspection, surfaceLine } from './slider';
import { type MachineModel, TAPE } from './types';
import { loom, tapeCollector, yarnCreel } from './weaving';

export type { Flow, MachineModel, Motion, MovingPart } from './types';

export type ModelType = Exclude<MachineType, 'asrs'>;

/** Some types serve several departments and look different in each. Empty for the rest. */
export function variantOf(def: Pick<MachineDef, 'type' | 'departmentId'>): string {
  if (def.type !== 'chainAssembly' && def.type !== 'inspection' && def.type !== 'sorter') return '';
  return def.departmentId.replace(/\d+$/, '');
}

const LINE_OF: Record<string, Line> = { COL: 'coil', MET: 'metal', VIS: 'vislon' };

function inspection(v: string): MachineModel {
  if (v === 'SLD') return sliderInspection();
  if (v === 'MET') return webInspection('chainMetal', '#2d3f5c');
  if (v === 'VIS') return webInspection('chain', '#2c6e57');
  if (v === 'COL') return webInspection('chain', '#8a4168');
  return webInspection('tape', v === 'DYE' ? '#b8517f' : TAPE);
}

const FACTORIES: Record<ModelType, (variant: string) => MachineModel> = {
  loom,
  yarnCreel,
  tapeCollector,
  dyeing,
  dryer,
  materialPrep,
  formingPress,
  surfaceLine,
  rotaryAssembly,
  sorter: (v) => sorter(v === 'SLD' ? 'slider' : 'bag'),
  inspection,
  coilFormer,
  chainAssembly: (v) => chainAssembly(LINE_OF[v] ?? 'coil'),
  pelletFeeder,
  molding,
  metalElement,
  finishing,
  packer,
  labeler,
};
export const MODEL_TYPES = Object.keys(FACTORIES) as ModelType[];

const cache = new Map<string, MachineModel>();

/** Geometry is built once per type, variant and level of detail, and shared by every machine that uses it. */
export function machineModel(type: ModelType, variant = '', lod: Lod = 1): MachineModel {
  const key = `${type}:${variant}:${lod}`;
  let m = cache.get(key);
  if (!m) {
    m = withLod(lod, () => FACTORIES[type](variant));
    cache.set(key, m);
  }
  return m;
}

/**
 * Optional GLB/GLTF replacements, e.g. { loom: '/models/loom.glb' }. Put the file in apps/web/public/models.
 * A listed type is loaded instead of its procedural model; node animations inside the file are not driven.
 */
export const MODEL_OVERRIDES: Partial<Record<MachineType, string>> = {};
