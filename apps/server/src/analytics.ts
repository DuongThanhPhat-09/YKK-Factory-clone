import {
  aggregateOee,
  type AnalyticsDto,
  buildingById,
  departmentById,
  DEPARTMENTS,
  LINES,
  MACHINE_STATUSES,
  machineById,
  MACHINES,
  type MachineDef,
  type MachineStatus,
  safeDiv,
  STAGES,
} from '@twin/shared';
import type { Db } from './db';
import { HEADLINE_DEPARTMENT, SimulationError } from './engine/engine';
import { BUCKET_MIN } from './engine/state';
import type { Runtime } from './runtime';

interface Scope {
  name: string;
  machines: MachineDef[];
  /** Machines whose good count is the headline output. */
  outputs: MachineDef[];
}

const departmentOutputs = (id: string) => {
  const d = departmentById.get(id)!;
  return MACHINES.filter((m) => m.departmentId === id && m.stageId === d.outputStage);
};
