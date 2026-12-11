import { BASE_DEMAND, DEPARTMENTS, WAREHOUSES } from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { balance } from '../src/engine/balance';
import { SimulationEngine } from '../src/engine/engine';
import { dependencies, flowLive } from '../src/engine/flow-view';

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const of = (e: SimulationEngine, id: string) => flowLive(e).balance.find((b) => b.departmentId === id)!;

describe('production balance', () => {
  it('only reads the simulation', () => {
    const e = fresh();
    e.runFor(30);
    const before = JSON.stringify(e.state);
    balance(e, dependencies(e));
    expect(JSON.stringify(e.state)).toBe(before);
  });
});
