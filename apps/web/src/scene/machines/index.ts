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
