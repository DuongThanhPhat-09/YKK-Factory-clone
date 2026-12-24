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
  'Independent demonstration of a fictional factory. All layouts, machines and metrics are simulated.';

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
    name: 'Plastic Fasteners',
    short: 'Plastic',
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

export const LINES: LineDef[] = [
  { id: 'L-SLD-A', name: 'Slider Line A', departmentId: 'SLD' },
  { id: 'L-WH1', name: 'ASRS 1', departmentId: 'WH1' },
  { id: 'L-WVG-A', name: 'Weaving Line A', departmentId: 'WVG' },
  { id: 'L-WVG-B', name: 'Weaving Line B', departmentId: 'WVG' },
  { id: 'L-WVG-C', name: 'Yarn & Tape Handling', departmentId: 'WVG' },
  { id: 'L-DYE-A', name: 'Dyeing Line A', departmentId: 'DYE' },
  { id: 'L-DYE-B', name: 'Drying & Inspection', departmentId: 'DYE' },
  { id: 'L-WH2', name: 'ASRS 2', departmentId: 'WH2' },
  { id: 'L-COL-1', name: 'Coil Line 1', departmentId: 'COL1' },
  { id: 'L-MET-1', name: 'Metal Line 1', departmentId: 'MET' },
  { id: 'L-PCK-1', name: 'Packing Line 1', departmentId: 'PCK' },
  { id: 'L-WH3', name: 'ASRS 3', departmentId: 'WH3' },
  { id: 'L-COL-2', name: 'Coil Line 2', departmentId: 'COL2' },
  { id: 'L-VIS-1', name: 'Plastic Line 1', departmentId: 'VIS' },
];

const f = (code: string, category: FaultCategory, text: string): FaultMode => ({ code, category, text });
const w = (code: string, sensor: 'temperature' | 'vibration', text: string) => ({
  ...f(code, sensor === 'temperature' ? 'Thermal' : 'Mechanical', text),
  sensor,
});

interface ProfileRow {
  label: string;
  size: [number, number, number];
  /** nominal, warn */
  temp: [number, number];
  vib: [number, number];
  /** idle kW, running kW */
  power: [number, number];
  /** mean minutes between failures, mean minutes to repair */
  rel: [number, number];
  defect: number;
  faults: FaultMode[];
  warning: MachineProfile['warning'];
}

/** Fictional behaviour profiles. None of these values describe real equipment. */
// prettier-ignore
const PROFILE_ROWS: Record<MachineType, ProfileRow> = {
  materialPrep: {
    label: 'Material Preparation Unit', size: [3.8, 3.4, 4.2], temp: [62, 80], vib: [2, 4.5], power: [4, 22], rel: [2200, 12], defect: 0.003,
    faults: [f('PREP-F1', 'Mechanical', 'Feed agitator stalled'), f('PREP-F2', 'Thermal', 'Preparation unit over-temperature')],
    warning: w('PREP-W', 'temperature', 'Preparation temperature rising'),
  },
  formingPress: {
    label: 'Component Forming Press', size: [3.4, 3.2, 4], temp: [48, 66], vib: [3.4, 6], power: [3, 18], rel: [1500, 16], defect: 0.006,
    faults: [f('PRESS-F1', 'Mechanical', 'Forming press ram fault'), f('PRESS-F2', 'Jam / blockage', 'Component feed jam at forming press')],
    warning: w('PRESS-W', 'vibration', 'Forming press vibration high'),
  },
  surfaceLine: {
    label: 'Surface Processing Line', size: [7.2, 3.2, 3.6], temp: [54, 70], vib: [1.4, 3.5], power: [5, 26], rel: [2000, 18], defect: 0.005,
    faults: [f('SURF-F1', 'Mechanical', 'Surface line transfer hoist stopped'), f('SURF-F2', 'Process', 'Surface process parameter out of band')],
    warning: w('SURF-W', 'temperature', 'Surface process temperature drifting'),
  },
  rotaryAssembly: {
    label: 'Slider Assembly Machine', size: [4.2, 4.2, 3.2], temp: [38, 55], vib: [2.2, 4.6], power: [2, 9], rel: [1300, 14], defect: 0.008,
    faults: [f('ASSY-F1', 'Mechanical', 'Slider assembly machine indexing fault'), f('ASSY-F2', 'Jam / blockage', 'Slider component jam in bowl feeder')],
    warning: w('ASSY-W', 'vibration', 'Assembly indexer vibration high'),
  },
  inspection: {
    label: 'Inspection Station', size: [4.2, 2.6, 2.6], temp: [30, 45], vib: [0.7, 2.2], power: [1, 3.5], rel: [3200, 9], defect: 0.004,
    faults: [f('INSP-F1', 'Electrical', 'Inspection camera communication lost'), f('INSP-F2', 'Process', 'Inspection calibration check failed')],
    warning: w('INSP-W', 'temperature', 'Inspection illumination unit running hot'),
  },
  sorter: {
    label: 'Sorting Conveyor', size: [7.2, 3, 2.2], temp: [36, 52], vib: [1.8, 4], power: [1.5, 6], rel: [1900, 10], defect: 0.002,
    faults: [f('SORT-F1', 'Jam / blockage', 'Sorting conveyor blockage'), f('SORT-F2', 'Electrical', 'Diverter actuator fault')],
    warning: w('SORT-W', 'vibration', 'Conveyor drive vibration high'),
  },
  yarnCreel: {
    label: 'Yarn Supply Creel', size: [3, 8.4, 3.4], temp: [30, 44], vib: [1.2, 3], power: [1, 4], rel: [2800, 8], defect: 0.002,
    faults: [f('YARN-F1', 'Process', 'Yarn tension lost at supply creel')],
    warning: w('YARN-W', 'vibration', 'Creel spindle vibration high'),
  },
  loom: {
    label: 'Weaving Machine', size: [5, 3.8, 3], temp: [42, 58], vib: [3, 5.4], power: [2, 11], rel: [1150, 13], defect: 0.008,
    faults: [f('WVG-F1', 'Process', 'Weaving machine stopped: yarn break detected'), f('WVG-F2', 'Mechanical', 'Weaving machine stopped: drive fault')],
    warning: w('WVG-W', 'vibration', 'Weaving machine vibration high'),
  },
  tapeCollector: {
    label: 'Tape Collection Station', size: [4.2, 2.6, 2.6], temp: [34, 50], vib: [1.6, 3.6], power: [1.5, 6], rel: [2400, 9], defect: 0.002,
    faults: [f('TAPE-F1', 'Mechanical', 'Collection roller drive fault')],
    warning: w('TAPE-W', 'vibration', 'Collection roller vibration high'),
  },
  dyeing: {
    label: 'Dyeing Machine', size: [5.4, 4.2, 4], temp: [84, 102], vib: [1.6, 3.8], power: [8, 46], rel: [1500, 20], defect: 0.007,
    faults: [f('DYE-F1', 'Thermal', 'Dyeing machine overheating: safety stop'), f('DYE-F2', 'Mechanical', 'Dyeing machine circulation pump fault')],
    warning: w('DYE-W', 'temperature', 'Dyeing machine temperature high'),
  },
  dryer: {
    label: 'Drying Station', size: [6.8, 3, 3.2], temp: [96, 114], vib: [1.8, 4], power: [7, 38], rel: [2100, 15], defect: 0.003,
    faults: [f('DRY-F1', 'Thermal', 'Drying station over-temperature trip'), f('DRY-F2', 'Electrical', 'Drying fan drive fault')],
    warning: w('DRY-W', 'vibration', 'Dryer fan vibration high'),
  },
  coilFormer: {
    label: 'Coil Forming Machine', size: [4, 2.8, 2.8], temp: [72, 90], vib: [2.6, 4.8], power: [2, 10], rel: [1300, 13], defect: 0.007,
    faults: [f('COIL-F1', 'Mechanical', 'Coil forming mandrel fault'), f('COIL-F2', 'Process', 'Monofilament feed interrupted')],
    warning: w('COIL-W', 'vibration', 'Coil machine vibration warning'),
  },
  chainAssembly: {
    label: 'Chain Assembly Machine', size: [5.2, 2.8, 2.8], temp: [40, 56], vib: [2.8, 5], power: [2, 9], rel: [1400, 12], defect: 0.006,
    faults: [f('CHN-F1', 'Mechanical', 'Chain assembly head fault'), f('CHN-F2', 'Process', 'Tape misalignment at chain assembly')],
    warning: w('CHN-W', 'vibration', 'Chain assembly vibration high'),
  },
  pelletFeeder: {
    label: 'Pellet Feeding Unit', size: [3.4, 3.4, 4.4], temp: [58, 76], vib: [1.5, 3.6], power: [2, 12], rel: [2600, 10], defect: 0.001,
    faults: [f('PEL-F1', 'Jam / blockage', 'Pellet conveying line blocked')],
    warning: w('PEL-W', 'temperature', 'Pellet dryer temperature high'),
  },
  molding: {
    label: 'Element Molding Machine', size: [6.6, 2.8, 3], temp: [88, 106], vib: [2.2, 4.4], power: [6, 32], rel: [1400, 17], defect: 0.008,
    faults: [f('MLD-F1', 'Thermal', 'Molding machine heater zone fault'), f('MLD-F2', 'Mechanical', 'Molding machine clamp fault')],
    warning: w('MLD-W', 'temperature', 'Molding zone temperature high'),
  },
  metalElement: {
    label: 'Metal Element Machine', size: [3.8, 2.8, 3], temp: [50, 68], vib: [3.6, 6.2], power: [2, 14], rel: [1300, 14], defect: 0.007,
    faults: [f('MEL-F1', 'Mechanical', 'Element punch fault'), f('MEL-F2', 'Jam / blockage', 'Wire feed jam')],
    warning: w('MEL-W', 'vibration', 'Element machine vibration high'),
  },
  finishing: {
    label: 'Zipper Finishing Machine', size: [4.8, 2.8, 2.8], temp: [38, 54], vib: [2, 4.2], power: [2, 8], rel: [1400, 11], defect: 0.007,
    faults: [f('FIN-F1', 'Mechanical', 'Slider mounting head fault'), f('FIN-F2', 'Jam / blockage', 'Finishing infeed jam')],
    warning: w('FIN-W', 'vibration', 'Finishing head vibration high'),
  },
  packer: {
    label: 'Packing Machine', size: [4.8, 3, 2.8], temp: [36, 52], vib: [1.8, 4], power: [2, 8], rel: [1400, 10], defect: 0.003,
    faults: [f('PCK-F1', 'Jam / blockage', 'Packaging conveyor blockage'), f('PCK-F2', 'Electrical', 'Packing machine sealer fault')],
    warning: w('PCK-W', 'vibration', 'Packing drive vibration high'),
  },
  labeler: {
    label: 'Labeling Station', size: [4.2, 2.6, 2.4], temp: [32, 48], vib: [1, 2.8], power: [1, 3.5], rel: [2400, 8], defect: 0.002,
    faults: [f('LBL-F1', 'Jam / blockage', 'Label web jam')],
    warning: w('LBL-W', 'vibration', 'Label head vibration high'),
  },
  asrs: {
    label: 'Automated Storage System', size: [7.5, 28, 7], temp: [34, 50], vib: [1.6, 3.8], power: [3, 15], rel: [2600, 12], defect: 0,
    faults: [f('ASRS-F1', 'Mechanical', 'Warehouse equipment unavailable: crane fault'), f('ASRS-F2', 'Electrical', 'Warehouse equipment unavailable: positioning fault')],
    warning: w('ASRS-W', 'vibration', 'Storage crane vibration high'),
  },
};

export const PROFILES = Object.fromEntries(
  Object.entries(PROFILE_ROWS).map(([type, r]): [string, MachineProfile] => [
    type,
    {
      label: r.label,
      footprint: [r.size[0], r.size[1]],
      height: r.size[2],
      nominalTemp: r.temp[0],
      warnTemp: r.temp[1],
      nominalVib: r.vib[0],
      warnVib: r.vib[1],
      powerIdle: r.power[0],
      powerRun: r.power[1],
      mtbfMin: r.rel[0],
      mttrMin: r.rel[1],
      defectRate: r.defect,
      faults: r.faults,
      warning: r.warning,
    },
  ]),
) as Record<MachineType, MachineProfile>;

type Row = [
  id: string,
  name: string,
  type: MachineType,
  stage: string,
  dept: string,
  line: string,
  rate: number,
  unit: string,
  x: number,
  z: number,
  rot?: number,
];

// prettier-ignore
const ROWS: Row[] = [
  // Factory 1: slider manufacturing
  ['SLD-PREP-01', 'Material Preparation 01', 'materialPrep', 'sld-prep', 'SLD', 'L-SLD-A', 0.85, 'kg', -23, -12],
  ['SLD-FORM-01', 'Component Forming 01', 'formingPress', 'sld-form', 'SLD', 'L-SLD-A', 174, 'pcs', -14.5, -12],
  ['SLD-FORM-02', 'Component Forming 02', 'formingPress', 'sld-form', 'SLD', 'L-SLD-A', 174, 'pcs', -8, -12],
  ['SLD-SURF-01', 'Surface Processing 01', 'surfaceLine', 'sld-surf', 'SLD', 'L-SLD-A', 355, 'pcs', 2, -12],
  ['SLD-ASSY-01', 'Slider Assembly 01', 'rotaryAssembly', 'sld-assy', 'SLD', 'L-SLD-A', 174, 'pcs', 3.5, -1],
  ['SLD-ASSY-02', 'Slider Assembly 02', 'rotaryAssembly', 'sld-assy', 'SLD', 'L-SLD-A', 174, 'pcs', -5.5, -1],
  ['SLD-INSP-01', 'Slider Inspection 01', 'inspection', 'sld-insp', 'SLD', 'L-SLD-A', 350, 'pcs', -15, -1],
  ['SLD-SORT-01', 'Slider Sorting 01', 'sorter', 'sld-sort', 'SLD', 'L-SLD-A', 345, 'pcs', -10, 9],
  ['ASRS-01', 'Automated Warehouse Crane', 'asrs', 'wh', 'WH1', 'L-WH1', 1, 'mov', 19.5, -4],
  // Factory 2, floor 2: weaving
  ['YRN-01', 'Yarn Supply 01', 'yarnCreel', 'wvg-yarn', 'WVG', 'L-WVG-C', 3.7, 'kg', -19.5, -6.5],
  ['WVG-01', 'Weaving Machine 01', 'loom', 'wvg-weave', 'WVG', 'L-WVG-A', 29, 'm', -11, -12],
  ['WVG-02', 'Weaving Machine 02', 'loom', 'wvg-weave', 'WVG', 'L-WVG-A', 29, 'm', -2.5, -12],
  ['WVG-03', 'Weaving Machine 03', 'loom', 'wvg-weave', 'WVG', 'L-WVG-A', 29, 'm', 6, -12],
  ['WVG-04', 'Weaving Machine 04', 'loom', 'wvg-weave', 'WVG', 'L-WVG-B', 29, 'm', -11, -2],
  ['WVG-05', 'Weaving Machine 05', 'loom', 'wvg-weave', 'WVG', 'L-WVG-B', 29, 'm', -2.5, -2],
  ['WVG-06', 'Weaving Machine 06', 'loom', 'wvg-weave', 'WVG', 'L-WVG-B', 29, 'm', 6, -2],
  ['TCL-01', 'Tape Collection 01', 'tapeCollector', 'wvg-collect', 'WVG', 'L-WVG-C', 182, 'm', 17, -7],
  ['WIN-01', 'Tape Inspection 01', 'inspection', 'wvg-insp', 'WVG', 'L-WVG-C', 178, 'm', 17, 4],
  // Factory 2, floor 1: dyeing
  ['DYE-01', 'Dyeing Machine 01', 'dyeing', 'dye-dye', 'DYE', 'L-DYE-A', 43, 'm', -18, -12],
  ['DYE-02', 'Dyeing Machine 02', 'dyeing', 'dye-dye', 'DYE', 'L-DYE-A', 43, 'm', -9.5, -12],
  ['DYE-03', 'Dyeing Machine 03', 'dyeing', 'dye-dye', 'DYE', 'L-DYE-A', 43, 'm', -18, -2.5],
  ['DYE-04', 'Dyeing Machine 04', 'dyeing', 'dye-dye', 'DYE', 'L-DYE-A', 43, 'm', -9.5, -2.5],
  ['DRY-01', 'Drying Station 01', 'dryer', 'dye-dry', 'DYE', 'L-DYE-B', 88, 'm', 3, -12],
  ['DRY-02', 'Drying Station 02', 'dryer', 'dye-dry', 'DYE', 'L-DYE-B', 88, 'm', 3, -2.5],
  ['DIN-01', 'Dyed Tape Inspection 01', 'inspection', 'dye-insp', 'DYE', 'L-DYE-B', 175, 'm', 4, 8],
  ['ASRS-02', 'Tape & Chain Storage Crane', 'asrs', 'wh', 'WH2', 'L-WH2', 1.33, 'mov', 16.2, -4],
  // Factory 3, floor 1: coil, metal, packing, shipping
  ['CFM-01', 'Coil Forming 01', 'coilFormer', 'col-form', 'COL1', 'L-COL-1', 11, 'm', -25, -15.5],
  ['CFM-02', 'Coil Forming 02', 'coilFormer', 'col-form', 'COL1', 'L-COL-1', 11, 'm', -25, -10],
  ['CCH-01', 'Coil Chain Assembly 01', 'chainAssembly', 'col-chain', 'COL1', 'L-COL-1', 22, 'm', -17, -12.7],
  ['CIN-01', 'Coil Chain Inspection 01', 'inspection', 'col-insp', 'COL1', 'L-COL-1', 22.6, 'm', -9, -12.7],
  ['MEL-01', 'Metal Element Machine 01', 'metalElement', 'met-elem', 'MET', 'L-MET-1', 9.8, 'm', -25, -1.5],
  ['MEL-02', 'Metal Element Machine 02', 'metalElement', 'met-elem', 'MET', 'L-MET-1', 9.8, 'm', -25, 4.2],
  ['MCH-01', 'Metal Chain Assembly 01', 'chainAssembly', 'met-chain', 'MET', 'L-MET-1', 19.6, 'm', -17, 1.2],
  ['MIN-01', 'Metal Chain Inspection 01', 'inspection', 'met-insp', 'MET', 'L-MET-1', 20, 'm', -9, 1.2],
  ['FIN-01', 'Zipper Finishing 01', 'finishing', 'pck-finish', 'PCK', 'L-PCK-1', 164, 'pcs', 0, -15],
  ['FIN-02', 'Zipper Finishing 02', 'finishing', 'pck-finish', 'PCK', 'L-PCK-1', 164, 'pcs', 0, -9.5],
  ['PSR-01', 'Product Sorting 01', 'sorter', 'pck-sort', 'PCK', 'L-PCK-1', 345, 'pcs', 10.5, -12.2],
  ['PCK-01', 'Packing Machine 01', 'packer', 'pck-pack', 'PCK', 'L-PCK-1', 172, 'pcs', 11, -5.5],
  ['PCK-02', 'Packing Machine 02', 'packer', 'pck-pack', 'PCK', 'L-PCK-1', 172, 'pcs', 11, 0],
  ['LBL-01', 'Labeling Station 01', 'labeler', 'pck-label', 'PCK', 'L-PCK-1', 342, 'pcs', 11, 6],
  ['ASRS-03', 'Shipping Warehouse Crane', 'asrs', 'wh', 'WH3', 'L-WH3', 1, 'mov', 23.8, -3.5],
  // Factory 3, floor 2: coil, plastic
  ['CFM-03', 'Coil Forming 03', 'coilFormer', 'col-form', 'COL2', 'L-COL-2', 11, 'm', -24, -10],
  ['CFM-04', 'Coil Forming 04', 'coilFormer', 'col-form', 'COL2', 'L-COL-2', 11, 'm', -24, -3],
  ['CCH-02', 'Coil Chain Assembly 02', 'chainAssembly', 'col-chain', 'COL2', 'L-COL-2', 22, 'm', -15, -6.5],
  ['CIN-02', 'Coil Chain Inspection 02', 'inspection', 'col-insp', 'COL2', 'L-COL-2', 22.6, 'm', -7, -6.5],
  ['PEL-01', 'Pellet Feeding 01', 'pelletFeeder', 'vis-feed', 'VIS', 'L-VIS-1', 0.56, 'kg', 4, -6.5],
  ['VMD-01', 'Element Molding 01', 'molding', 'vis-mold', 'VIS', 'L-VIS-1', 12.2, 'm', 12.5, -10],
  ['VMD-02', 'Element Molding 02', 'molding', 'vis-mold', 'VIS', 'L-VIS-1', 12.2, 'm', 12.5, -3],
  ['VCH-01', 'Plastic Chain Processing 01', 'chainAssembly', 'vis-chain', 'VIS', 'L-VIS-1', 24.6, 'm', 22.5, -6.5],
  ['VIN-01', 'Plastic Chain Inspection 01', 'inspection', 'vis-insp', 'VIS', 'L-VIS-1', 25, 'm', 22.5, 2],
];

/** Share of ideal rate planned as the production target. */
export const TARGET_FACTOR = 0.85;

export const MACHINES: MachineDef[] = ROWS.map(
  ([id, name, type, stageId, departmentId, lineId, idealRate, unit, x, z, rotation = 0]) => {
    const dept = DEPARTMENTS.find((d) => d.id === departmentId)!;
    return {
      id,
      name,
      type,
      stageId,
      departmentId,
      lineId,
      idealRate,
      unit,
      x,
      z,
      rotation,
      buildingId: dept.buildingId,
      floorId: dept.floorId,
      targetRate: idealRate * TARGET_FACTOR,
    };
  },
);

export const machineById: ReadonlyMap<string, MachineDef> = new Map(MACHINES.map((m) => [m.id, m]));
export const departmentById: ReadonlyMap<string, DepartmentDef> = new Map(DEPARTMENTS.map((d) => [d.id, d]));
export const buildingById: ReadonlyMap<string, BuildingDef> = new Map(BUILDINGS.map((b) => [b.id, b]));
