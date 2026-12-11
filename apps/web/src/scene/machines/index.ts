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
