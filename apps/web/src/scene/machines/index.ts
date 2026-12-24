import { machineById, type MachineDef, type MachineType } from '@twin/shared';
import * as THREE from 'three';
import { type Control, type Lod, withControls, withLod } from '../kit';
import { dryer, dyeing } from './dyeing';
import { chainAssembly, coilFormer, type Line, metalElement, molding, pelletFeeder } from './fasteners';
import { finishing, labeler, packer, sorter, webInspection } from './packing';
import { formingPress, materialPrep, rotaryAssembly, sliderInspection, surfaceLine } from './slider';
import { type MachineModel, type Ports, TAPE } from './types';
import { loom, tapeCollector, yarnCreel } from './weaving';

export type { Flow, MachineModel, Motion, MovingPart, Ports } from './types';

export type ModelType = Exclude<MachineType, 'asrs'>;

/** Some types serve several departments and look different in each. Empty for the rest. */
export function variantOf(def: Pick<MachineDef, 'type' | 'departmentId'>): string {
  if (def.type !== 'chainAssembly' && def.type !== 'inspection' && def.type !== 'sorter') return '';
  return def.departmentId.replace(/\d+$/, '');
}

const LINE_OF: Record<string, Line> = { COL: 'coil', MET: 'metal', VIS: 'plastic' };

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
    const [model, panels] = withControls(() => withLod(lod, () => FACTORIES[type](variant)));
    m = model;
    m.control ??= panels[0];
    cache.set(key, m);
  }
  return m;
}

/** A control box of its own, for a model that has no control panel: what it stands on, and where. */
export interface ControlPlace extends Control {
  /** Drawn as a box on a post, standing on the floor, rather than on a panel of the machine. */
  box: boolean;
}

/**
 * Where the stop button of a model is. Without a panel of its own, a box on a post stands at the front right corner of
 * the machine, on the operator's side (+z), within its footprint so that it is in nobody's way.
 */
export function controlOf(model: MachineModel): ControlPlace {
  if (model.control) return { ...model.control, box: false };
  const box = new THREE.Box3();
  for (const p of model.fixed) {
    if (!p.geometry.boundingBox) p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return { at: [box.max.x - 0.3, 1.15, box.max.z - 0.12], facing: 0, box: true };
}

/**
 * Optional GLB/GLTF replacements, e.g. { loom: '/models/loom.glb' }. Put the file in apps/web/public/models.
 * A listed type is loaded instead of its procedural model; node animations inside the file are not driven.
 */
export const MODEL_OVERRIDES: Partial<Record<MachineType, string>> = {};

/**
 * Where material goes in, is worked on and comes out. Models that do not say are taken to work from left to right
 * along their length, at the height of their working surface.
 */
export function portsOf(model: MachineModel): Ports {
  if (model.ports) return model.ports;
  const box = new THREE.Box3();
  for (const p of model.fixed) box.union(p.geometry.boundingBox!);
  const y = Math.min(1.3, box.min.y + (box.max.y - box.min.y) * 0.45);
  const z = (box.min.z + box.max.z) / 2;
  return {
    input: { at: [box.min.x + 0.3, y, z], dir: [1, 0, 0] },
    process: [(box.min.x + box.max.x) / 2, y, z],
    output: { at: [box.max.x - 0.3, y, z], dir: [1, 0, 0] },
  };
}

/** Ports of a machine on the floor, or null for one that has no model of its own. */
export function machinePorts(id: string): Ports | null {
  const def = machineById.get(id);
  if (!def || def.type === 'asrs') return null;
  return portsOf(machineModel(def.type, variantOf(def)));
}
