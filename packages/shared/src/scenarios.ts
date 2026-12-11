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
