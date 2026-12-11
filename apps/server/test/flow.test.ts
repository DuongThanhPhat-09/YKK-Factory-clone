import {
  BATCH_QTY,
  BOM,
  bufferById,
  bufferMaterial,
  BUFFERS,
  bufferUsers,
  inputFor,
  MACHINES,
  materialById,
  MATERIALS,
  type MaterialType,
  MIN_BATCH,
  roundQty,
  STAGES,
  stageById,
  transportPath,
  transportPlan,
  UnitError,
  WAREHOUSES,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { bottlenecks, dependencies, flowLive } from '../src/engine/flow-view';
import type { EngineState } from '../src/engine/state';
import { createWarmEngine } from '../src/runtime';

let warm: SimulationEngine;
beforeAll(() => {
  warm = createWarmEngine();
  for (const m of MACHINES)
    if (!['RUNNING', 'IDLE'].includes(warm.machine(m.id).status)) warm.recoverMachine(m.id);
  warm.drainEvents();
});
const fresh = () => warm.clone();
/** A plant in which machines do not break down by themselves. */
const steady = () => {
  const e = fresh();
  const run = e.step.bind(e);
  e.step = () => {
    run();
    for (const m of MACHINES) {
      const rt = e.machine(m.id);
      if (rt.until !== null && (rt.status === 'FAULT' || rt.status === 'WARNING')) e.recoverMachine(m.id);
    }
  };
  return e;
};
