import { buildingById, type BuildingId, departmentById, machineById, type ProductId } from '@twin/shared';
import { create } from 'zustand';
import { type FlowFilter, NO_FILTER } from '../scene/flow/where';

export type ModuleId =
  | 'twin'
  | 'process'
  | 'machines'
  | 'batches'
  | 'stock'
  | 'events'
  | 'logistics'
  | 'warehouse'
  | 'dashboard'
  | 'flowstats'
  | 'bottlenecks'
  | 'alarms'
  | 'maintenance'
  | 'insights'
  | 'lab'
  | 'layout'
  | 'settings'
  | 'about';
export type CameraPreset = 'overview' | 'iso' | 'top' | 'F1' | 'F2' | 'F3' | 'free';
export type Quality = 'LOW' | 'MEDIUM' | 'HIGH';
/** Material flow view: the whole network, one product's route, or the actual batches. */
export type FlowMode = 'overview' | 'route' | 'live';
export const QUALITIES: Quality[] = ['LOW', 'MEDIUM', 'HIGH'];
export type LightingPreset = 'DAY' | 'NIGHT' | 'INSPECTION';
export const LIGHTING_PRESETS: LightingPreset[] = ['DAY', 'NIGHT', 'INSPECTION'];

interface UiStore {
  module: ModuleId;
  building: BuildingId | null;
  /** Building whose interior is open. */
  entered: BuildingId | null;
  floorId: string | null;
  departmentId: string | null;
  machineId: string | null;
  /** Door whose card is open. */
  doorId: string | null;
  selectDoor: (id: string | null) => void;
  preset: CameraPreset;
  /** Changes whenever the camera should move. */
  cameraTick: number;
  quality: Quality;
  showLabels: boolean;
  showFlow: boolean;
  /** Keeps the walls of an open building as a transparent shell. */
  showShell: boolean;
  lighting: LightingPreset;
  /** Camera moved in close on the selected machine. */
  closeUp: boolean;
  route: ProductId | null;
  flowMode: FlowMode;
  flowFilter: FlowFilter;
  showBottlenecks: boolean;
  /** Everything about the selection is shown, rather than the essentials. */
  details: boolean;
  /** Selected batch. */
  batchId: string | null;
  /** Machine the camera looks at without opening its details. */
  focusId: string | null;
  dashboardScope: { type: string; id: string };

  setModule: (m: ModuleId) => void;
  setPreset: (p: CameraPreset) => void;
  selectBuilding: (id: BuildingId) => void;
  enter: (id: BuildingId, floorId?: string) => void;
  leave: () => void;
  setFloor: (floorId: string) => void;
  selectDepartment: (id: string) => void;
  selectMachine: (id: string) => void;
  /** Selects a machine and moves in close. */
  focusMachine: (id: string) => void;
  /** Returns the camera to the standard view of whatever is selected. */
  resetView: () => void;
  clearMachine: () => void;
  overview: () => void;
  setQuality: (q: Quality) => void;
  setLighting: (l: LightingPreset) => void;
  toggle: (key: 'showLabels' | 'showFlow' | 'showShell' | 'showBottlenecks') => void;
  setFlowMode: (m: FlowMode) => void;
  setFlowFilter: (f: Partial<FlowFilter>) => void;
  setDetails: (on: boolean) => void;
  /** Puts away what is open, one thing at a time. Says whether there was anything. */
  back: () => boolean;
  /** Opens the details of a batch. */
  selectBatch: (id: string | null) => void;
  /** Also moves the camera: to the machine the batch is at, or out to the whole complex. */
  showBatch: (id: string, at: string | null) => void;
  setRoute: (r: ProductId | null) => void;
  openDashboard: (type: string, id: string) => void;
}

const QUALITY_KEY = 'twin.quality';
const savedQuality = (): Quality => {
  const q = localStorage.getItem(QUALITY_KEY);
  return q === 'LOW' || q === 'HIGH' ? q : 'MEDIUM';
};

const LIGHTING_KEY = 'twin.lighting';
const savedLighting = (): LightingPreset =>
  LIGHTING_PRESETS.find((l) => l === localStorage.getItem(LIGHTING_KEY)) ?? 'DAY';
