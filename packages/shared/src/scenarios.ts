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
