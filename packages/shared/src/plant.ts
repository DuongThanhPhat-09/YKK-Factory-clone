import type {
  BuildingDef,
  DepartmentDef,
  FaultCategory,
  FaultMode,
  LineDef,
  MachineDef,
  MachineProfile,
  MachineType,
} from './types';

export const DISCLAIMER = 'Conceptual 3D Simulation - Not an Actual Plant Layout';
export const INDEPENDENCE_NOTICE =
  'Independent demonstration. Not an official YKK system. All layouts, machines and metrics are simulated.';

/** Simulated clock origin. Fixed, so runs are reproducible. */
export const SIM_EPOCH_MS = Date.UTC(2026, 0, 5, 6, 0, 0);
export const simTimeToIso = (minute: number): string =>
  new Date(SIM_EPOCH_MS + minute * 60_000).toISOString();
export function formatSimTime(minute: number): string {
  const iso = simTimeToIso(minute);
  const day =
    Math.floor((SIM_EPOCH_MS + minute * 60_000) / 86_400_000) - Math.floor(SIM_EPOCH_MS / 86_400_000) + 1;
  return `D${day} ${iso.slice(11, 16)}`;
}

/*
 * REFERENCE (from the project brief): three buildings, their functions and the number of floors.
 * ASSUMPTION: every dimension, position and zone below.
 */
export const BUILDINGS: BuildingDef[] = [
  {
    id: 'F1',
    name: 'Factory 1',
    focus: 'Slider Manufacturing',
    position: [-66, 0],
    width: 56,
    depth: 38,
    floorHeight: 9,
    floors: [{ id: 'F1-1', buildingId: 'F1', level: 1, name: 'Floor 1' }],
  },
  {
    id: 'F2',
    name: 'Factory 2',
    focus: 'Dyeing & Weaving',
    position: [0, 0],
    width: 48,
    depth: 38,
    floorHeight: 8,
    floors: [
      { id: 'F2-1', buildingId: 'F2', level: 1, name: 'Floor 1' },
      { id: 'F2-2', buildingId: 'F2', level: 2, name: 'Floor 2' },
    ],
  },
  {
    id: 'F3',
    name: 'Factory 3',
    focus: 'Fasteners, Packing & Shipping',
    position: [68, 0],
    width: 60,
    depth: 40,
    floorHeight: 8,
    floors: [
      { id: 'F3-1', buildingId: 'F3', level: 1, name: 'Floor 1' },
      { id: 'F3-2', buildingId: 'F3', level: 2, name: 'Floor 2' },
    ],
  },
];

export const DEPARTMENTS: DepartmentDef[] = [
  {
    id: 'SLD',
    name: 'Slider Manufacturing',
    short: 'Slider',
    buildingId: 'F1',
    floorId: 'F1-1',
    color: '#338ced',
    zone: { x0: -27, z0: -18, x1: 10, z1: 13.5 },
    unit: 'pcs',
    outputStage: 'sld-sort',
    source: 'reference',
    description:
      'Conceptual slider line: preparation, forming, surface processing, assembly, inspection, sorting.',
  },
  {
    id: 'WH1',
    name: 'Automated Warehouse',
    short: 'Warehouse 1',
    buildingId: 'F1',
    floorId: 'F1-1',
    color: '#9887ef',
    zone: { x0: 12.5, z0: -18, x1: 27, z1: 17 },
    unit: 'loc',
    outputStage: null,
    source: 'reference',
    description: 'Automated storage for raw materials and finished sliders.',
  },
  {
    id: 'DYE',
    name: 'Dyeing',
    short: 'Dyeing',
    buildingId: 'F2',
    floorId: 'F2-1',
    color: '#e24d8b',
    zone: { x0: -23, z0: -18, x1: 10.5, z1: 12.5 },
    unit: 'm',
    outputStage: 'dye-insp',
    source: 'reference',
    description:
      'Illustrative tape dyeing, drying and inspection. No real recipes or formulations are modelled.',
  },
  {
    id: 'WH2',
    name: 'Tape & Chain Storage',
    short: 'Tape Storage',
    buildingId: 'F2',
    floorId: 'F2-1',
    color: '#9887ef',
    zone: { x0: 12, z0: -18, x1: 23, z1: 17 },
    unit: 'loc',
    outputStage: null,
    source: 'reference',
    description: 'Automated storage for dyed tape and zipper chain.',
  },
  {
    id: 'WVG',
    name: 'Weaving',
    short: 'Weaving',
    buildingId: 'F2',
    floorId: 'F2-2',
    color: '#00a888',
    zone: { x0: -23, z0: -18, x1: 23, z1: 12.5 },
    unit: 'm',
    outputStage: 'wvg-insp',
    source: 'reference',
    description: 'Yarn supply, narrow-fabric weaving machines, tape collection and inspection.',
  },
  {
    id: 'COL1',
    name: 'Coil Fasteners (Floor 1)',
    short: 'Coil 1',
    buildingId: 'F3',
    floorId: 'F3-1',
    color: '#d28e05',
    zone: { x0: -29, z0: -19, x1: -5, z1: -6.5 },
    unit: 'm',
    outputStage: 'col-insp',
    source: 'reference',
    description: 'Plastic coil fastener chain, ground-floor line.',
  },
  {
    id: 'MET',
    name: 'Metal Fasteners',
    short: 'Metal',
    buildingId: 'F3',
    floorId: 'F3-1',
    color: '#e76624',
    zone: { x0: -29, z0: -5.5, x1: -5, z1: 9 },
    unit: 'm',
    outputStage: 'met-insp',
    source: 'reference',
    description: 'Metal element processing and chain assembly.',
  },
  {
    id: 'PCK',
    name: 'Packing',
    short: 'Packing',
    buildingId: 'F3',
    floorId: 'F3-1',
    color: '#338ced',
    zone: { x0: -4, z0: -19, x1: 17.5, z1: 9 },
    unit: 'pcs',
    outputStage: 'pck-label',
    source: 'reference',
    description: 'Final assembly and finishing, sorting, packing and labelling.',
  },
  {
    id: 'WH3',
    name: 'Shipping Warehouse',
    short: 'Shipping',
    buildingId: 'F3',
    floorId: 'F3-1',
    color: '#9887ef',
    zone: { x0: 18.5, z0: -19, x1: 29, z1: 19 },
    unit: 'loc',
    outputStage: null,
    source: 'reference',
    description: 'Automated finished goods storage and shipping.',
  },
  {
    id: 'COL2',
    name: 'Coil Fasteners (Floor 2)',
    short: 'Coil 2',
    buildingId: 'F3',
    floorId: 'F3-2',
    color: '#d28e05',
    zone: { x0: -29, z0: -17, x1: -2, z1: 10 },
    unit: 'm',
    outputStage: 'col-insp',
    source: 'reference',
    description: 'Plastic coil fastener chain, upper-floor line.',
  },
  {
    id: 'VIS',
    name: 'Vislon Fasteners',
    short: 'Vislon',
    buildingId: 'F3',
    floorId: 'F3-2',
    color: '#0aac23',
    zone: { x0: 0, z0: -17, x1: 29, z1: 10 },
    unit: 'm',
    outputStage: 'vis-insp',
    source: 'reference',
    description: 'Conceptual moulded-plastic zipper chain line.',
  },
];
