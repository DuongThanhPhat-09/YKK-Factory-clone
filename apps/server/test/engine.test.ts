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

describe('determinism', () => {
  it('produces identical state for the same seed', () => {
    const a = SimulationEngine.create(7);
    const b = SimulationEngine.create(7);
    a.runFor(600);
    b.runFor(600);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
  it('differs for another seed', () => {
    const a = SimulationEngine.create(7);
    const b = SimulationEngine.create(8);
    a.runFor(600);
    b.runFor(600);
    expect(JSON.stringify(a.state.machines)).not.toBe(JSON.stringify(b.state.machines));
  });
  it('resumes exactly from a serialised snapshot', () => {
    const a = fresh();
    const b = SimulationEngine.fromState(JSON.parse(JSON.stringify(a.state)));
    a.runFor(120);
    b.runFor(120);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
});

describe('material flow', () => {
  it('keeps buffers within capacity and never negative', () => {
    const e = fresh();
    for (let i = 0; i < 2000; i++) {
      e.step();
      for (const b of BUFFERS) {
        const v = e.state.buffers[b.id]!;
        expect(v).toBeGreaterThanOrEqual(-1e-6);
        expect(v).toBeLessThanOrEqual(bufferById.get(b.id)!.capacity + 1e-6);
      }
    }
  });
});
