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
/** Where to look at a machine: all of it, where material goes in, where it is worked on, where it comes out. */
export type MachinePart = 'overview' | 'input' | 'process' | 'output';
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
  /** Person whose card is open. */
  personId: string | null;
  selectPerson: (id: string | null) => void;
  preset: CameraPreset;
  /** Changes whenever the camera should move. */
  cameraTick: number;
  /** The quality chosen. */
  quality: Quality;
  /**
   * The quality the picture is drawn at. It follows the chosen one once the graphics card has the shaders for it, so
   * that changing it does not stop the picture while they are compiled (see scene/QualityStage).
   */
  drawnQuality: Quality;
  /** Leaves out detail when the picture is slow for long. */
  adaptive: boolean;
  showLabels: boolean;
  showFlow: boolean;
  /** Keeps the walls of an open building as a transparent shell. */
  showShell: boolean;
  lighting: LightingPreset;
  /** Camera moved in close on the selected machine. */
  closeUp: boolean;
  /** Part of the selected machine the camera looks at. */
  machinePart: MachinePart;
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
  /** Opens a floor, or closes the buildings, and leaves the camera alone: something else moves it. */
  showFloor: (floorId: string | null) => void;
  setFloor: (floorId: string) => void;
  selectDepartment: (id: string) => void;
  selectMachine: (id: string) => void;
  /** Selects a machine and moves in close. */
  focusMachine: (id: string) => void;
  viewMachinePart: (part: MachinePart) => void;
  /** Returns the camera to the standard view of whatever is selected. */
  resetView: () => void;
  clearMachine: () => void;
  overview: () => void;
  setQuality: (q: Quality) => void;
  setAdaptive: (on: boolean) => void;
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

/**
 * The picture starts without the effects of HIGH, which take the most from the graphics card. They follow, as with any
 * change of quality, once the first pictures have been drawn (see store/graphics).
 */
export const startingQuality = (chosen: Quality): Quality => (chosen === 'HIGH' ? 'MEDIUM' : chosen);

const ADAPTIVE_KEY = 'twin.adaptive';

const LIGHTING_KEY = 'twin.lighting';
const savedLighting = (): LightingPreset =>
  LIGHTING_PRESETS.find((l) => l === localStorage.getItem(LIGHTING_KEY)) ?? 'DAY';

export const useUi = create<UiStore>((set) => {
  /** Applies a navigation change and moves the camera. */
  const go = (patch: Partial<UiStore>) =>
    set((s) => ({
      module: 'twin',
      closeUp: false,
      machinePart: 'overview',
      focusId: null,
      // Details follow from one machine to the next, but not out to a place.
      details: s.details && !!patch.machineId,
      // A batch stays selected while looking around, until something else is.
      batchId: patch.machineId || patch.departmentId ? null : s.batchId,
      doorId: null,
      personId: null,
      ...patch,
      cameraTick: s.cameraTick + 1,
    }));
  return {
    module: 'twin',
    building: null,
    entered: null,
    floorId: null,
    departmentId: null,
    machineId: null,
    doorId: null,
    selectDoor: (doorId) => set({ doorId, personId: null, details: false, batchId: null, machineId: null }),
    personId: null,
    selectPerson: (personId) =>
      set({ personId, doorId: null, details: false, batchId: null, machineId: null }),
    preset: 'overview',
    cameraTick: 0,
    quality: savedQuality(),
    drawnQuality: startingQuality(savedQuality()),
    adaptive: localStorage.getItem(ADAPTIVE_KEY) !== 'off',
    showLabels: true,
    showFlow: false,
    showShell: false,
    lighting: savedLighting(),
    closeUp: false,
    machinePart: 'overview',
    route: null,
    flowMode: 'overview',
    flowFilter: NO_FILTER,
    showBottlenecks: false,
    details: false,
    batchId: null,
    focusId: null,
    dashboardScope: { type: 'site', id: 'site' },

    setModule: (module) => set({ module }),
    setPreset: (preset) => {
      if (preset === 'free') set({ preset });
      else if (preset === 'F1' || preset === 'F2' || preset === 'F3') {
        go({ preset, building: preset, entered: null, floorId: null, departmentId: null, machineId: null });
      } else
        go({ preset, building: null, entered: null, floorId: null, departmentId: null, machineId: null });
    },
    selectBuilding: (id) =>
      go({ preset: id, building: id, entered: null, floorId: null, departmentId: null, machineId: null }),
    enter: (id, floorId) =>
      go({
        preset: id,
        building: id,
        entered: id,
        floorId: floorId ?? buildingById.get(id)!.floors[0]!.id,
        departmentId: null,
        machineId: null,
      }),
    showFloor: (floorId) => {
      const id = floorId ? (floorId.slice(0, 2) as BuildingId) : null;
      set({
        module: 'twin',
        preset: 'free',
        building: id,
        entered: id,
        floorId,
        departmentId: null,
        machineId: null,
        doorId: null,
        personId: null,
        batchId: null,
        focusId: null,
        closeUp: false,
        machinePart: 'overview',
        details: false,
      });
    },
    leave: () =>
      set((s) => ({
        entered: null,
        floorId: null,
        departmentId: null,
        machineId: null,
        focusId: null,
        details: false,
        preset: s.building ?? 'overview',
        cameraTick: s.cameraTick + 1,
      })),
    setFloor: (floorId) => go({ floorId, departmentId: null, machineId: null }),
    selectDepartment: (id) => {
      const d = departmentById.get(id);
      if (d)
        go({
          preset: d.buildingId,
          building: d.buildingId,
          entered: d.buildingId,
          floorId: d.floorId,
          departmentId: id,
          machineId: null,
        });
    },
    selectMachine: (id) => {
      const m = machineById.get(id);
      if (m)
        go({
          preset: m.buildingId,
          building: m.buildingId,
          entered: m.buildingId,
          floorId: m.floorId,
          departmentId: m.departmentId,
          machineId: id,
        });
    },
    focusMachine: (id) => {
      useUi.getState().selectMachine(id);
      set({ closeUp: true });
    },
    viewMachinePart: (part) => set((s) => ({ machinePart: part, cameraTick: s.cameraTick + 1 })),
    resetView: () =>
      set((s) => ({
        closeUp: false,
        preset: s.preset === 'free' ? (s.building ?? 'overview') : s.preset,
        cameraTick: s.cameraTick + 1,
      })),
    clearMachine: () =>
      set((s) => ({
        machinePart: 'overview',
        machineId: null,
        departmentId: null,
        focusId: null,
        closeUp: false,
        details: false,
        cameraTick: s.cameraTick + 1,
      })),
    overview: () =>
      go({
        preset: 'overview',
        building: null,
        entered: null,
        floorId: null,
        departmentId: null,
        machineId: null,
      }),
    setQuality: (quality) => {
      localStorage.setItem(QUALITY_KEY, quality);
      set({ quality });
    },
    setAdaptive: (adaptive) => {
      localStorage.setItem(ADAPTIVE_KEY, adaptive ? 'on' : 'off');
      set({ adaptive });
    },
    setLighting: (lighting) => {
      localStorage.setItem(LIGHTING_KEY, lighting);
      set({ lighting });
    },
    toggle: (key) => set((s) => ({ ...s, [key]: !s[key] })),
    // Choosing a product implies wanting to see its route.
    setRoute: (route) =>
      set((s) => ({
        route,
        showFlow: route !== null || s.showFlow,
        flowMode: route !== null ? 'route' : s.flowMode === 'route' ? 'overview' : s.flowMode,
      })),
    setFlowMode: (flowMode) =>
      set((s) => ({
        flowMode,
        showFlow: true,
        route: flowMode === 'route' ? (s.route ?? 'coil') : null,
      })),
    setFlowFilter: (f) => set((s) => ({ flowFilter: { ...s.flowFilter, ...f } })),
    setDetails: (details) => set({ details }),
    back: () => {
      const s = useUi.getState();
      if (s.details) set({ details: false });
      else if (s.doorId) set({ doorId: null });
      else if (s.personId) set({ personId: null });
      else if (s.batchId) s.selectBatch(null);
      else if (s.machineId) s.clearMachine();
      else return false;
      return true;
    },
    selectBatch: (batchId) =>
      set((s) => ({ batchId, personId: null, details: batchId !== null && s.details })),
    showBatch: (id, at) => {
      const m = at ? machineById.get(at) : undefined;
      if (m)
        go({
          preset: m.buildingId,
          building: m.buildingId,
          entered: m.buildingId,
          floorId: m.floorId,
          departmentId: m.departmentId,
          machineId: null,
          focusId: m.id,
          batchId: id,
        });
      else {
        go({
          preset: 'overview',
          building: null,
          entered: null,
          floorId: null,
          departmentId: null,
          machineId: null,
          batchId: id,
        });
        set({ showFlow: true, flowMode: 'live', route: null, flowFilter: NO_FILTER });
      }
    },
    openDashboard: (type, id) => set({ module: 'dashboard', dashboardScope: { type, id } }),
  };
});
