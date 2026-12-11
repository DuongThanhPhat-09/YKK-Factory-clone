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
