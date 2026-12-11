import { bufferById, BUFFERS, MACHINES, WAREHOUSES } from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { generateInsights } from '../src/engine/insights';
import { compareScenario } from '../src/engine/lab';
import { createWarmEngine } from '../src/runtime';

let warm: SimulationEngine;
beforeAll(() => {
  warm = createWarmEngine();
  // Settle every machine so tests start from a clean plant.
  for (const m of MACHINES)
    if (!['RUNNING', 'IDLE'].includes(warm.machine(m.id).status)) warm.recoverMachine(m.id);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const alarmsFor = (e: SimulationEngine, id: string) =>
  Object.values(e.state.alarms).filter((a) => a.machineId === id);
