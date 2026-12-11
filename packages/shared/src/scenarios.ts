/** Scenario definitions. Effects are engine modifiers; results always come from running the engine. */
export interface ScenarioParam {
  key: string;
  label: string;
  kind: 'number' | 'select';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  default: number | string;
}

export interface ScenarioDef {
  id: string;
  name: string;
  description: string;
  departmentId: string;
  params: ScenarioParam[];
}

const num = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  def: number,
): ScenarioParam => ({
  key,
  label,
  kind: 'number',
  min,
  max,
  step,
  unit,
  default: def,
});
const duration = (def: number) => num('durationMin', 'Disruption length', 15, 480, 15, 'min', def);
const horizon = num('horizonMin', 'Simulation horizon', 120, 1440, 60, 'min', 480);

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'weaving-failure',
    name: 'Weaving Machine Failure',
    departmentId: 'WVG',
    description: 'One or more weaving machines stop for a period.',
    params: [num('count', 'Failed weaving machines', 1, 6, 1, 'machines', 3), duration(180), horizon],
  },
  {
    id: 'dyeing-downtime',
    name: 'Dyeing Equipment Downtime',
    departmentId: 'DYE',
    description: 'Dyeing machines are unavailable, so woven tape backs up.',
    params: [num('count', 'Failed dyeing machines', 1, 4, 1, 'machines', 3), duration(180), horizon],
  },
  {
    id: 'coil-bottleneck',
    name: 'Coil Production Bottleneck',
    departmentId: 'COL1',
    description: 'Coil forming runs at reduced speed.',
    params: [num('ratePct', 'Coil forming speed', 5, 95, 5, '% of normal', 40), duration(240), horizon],
  },
  {
    id: 'slider-failure',
    name: 'Slider Assembly Failure',
    departmentId: 'SLD',
    description: 'Slider assembly machines stop, starving final assembly of sliders.',
    params: [num('count', 'Failed assembly machines', 1, 2, 1, 'machines', 2), duration(180), horizon],
  },
  {
    id: 'packing-congestion',
    name: 'Packaging Line Congestion',
    departmentId: 'PCK',
    description: 'Packing machines slow down and upstream buffers fill.',
    params: [num('ratePct', 'Packing speed', 5, 95, 5, '% of normal', 50), duration(180), horizon],
  },
  {
    id: 'warehouse-delay',
    name: 'Warehouse Retrieval Delay',
    departmentId: 'WH2',
    description: 'A storage crane takes longer per movement.',
    params: [
      {
        key: 'warehouseId',
        label: 'Warehouse',
        kind: 'select',
        default: 'WH2',
        options: [
          { value: 'WH1', label: 'Automated Warehouse (F1)' },
          { value: 'WH2', label: 'Tape & Chain Storage (F2)' },
          { value: 'WH3', label: 'Shipping Warehouse (F3)' },
        ],
      },
      num('slowdown', 'Crane cycle time', 1.5, 10, 0.5, 'x normal', 4),
      duration(240),
      horizon,
    ],
  },
  {
    id: 'transport-interruption',
    name: 'Transport Interruption',
    departmentId: 'COL1',
    description: 'Carts, lifts and yard shuttles slow down or stop, so goods arrive late.',
    params: [num('ratePct', 'Transport speed', 0, 90, 10, '% of normal', 20), duration(120), horizon],
  },
  {
    id: 'material-shortage',
    name: 'Material Shortage',
    departmentId: 'WH1',
    description: 'Deliveries of one raw material stop and its stock is cut.',
    params: [
      {
        key: 'itemId',
        label: 'Material',
        kind: 'select',
        default: 'raw-yarn',
        options: [
          { value: 'raw-yarn', label: 'Yarn' },
          { value: 'raw-mono', label: 'Monofilament' },
          { value: 'raw-pom', label: 'Molding pellets' },
          { value: 'raw-wire', label: 'Metal wire' },
          { value: 'raw-zinc', label: 'Slider alloy' },
        ],
      },
      num('stockPct', 'Stock remaining', 0, 100, 5, '%', 10),
      duration(360),
      horizon,
    ],
  },
  {
    id: 'demand-increase',
    name: 'Production Demand Increase',
    departmentId: 'PCK',
    description: 'Customer demand rises. Lines run faster, which raises wear and defects.',
    params: [num('demandPct', 'Extra demand', 5, 60, 5, '%', 25), duration(480), horizon],
  },
];

export const scenarioById: ReadonlyMap<string, ScenarioDef> = new Map(SCENARIOS.map((s) => [s.id, s]));

/** Fills defaults and clamps values to the declared ranges. */
export function normalizeParams(
  def: ScenarioDef,
  input: Record<string, unknown>,
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const p of def.params) {
    const v = input[p.key];
    if (p.kind === 'number') {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : Number(p.default);
      out[p.key] = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, n));
    } else {
      out[p.key] = p.options?.some((o) => o.value === v) ? String(v) : String(p.default);
    }
  }
  return out;
}
