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

  it('covers every department, with figures that are never negative', () => {
    const e = fresh();
    e.runFor(60);
    const list = flowLive(e).balance;
    expect(list.map((b) => b.departmentId)).toEqual(DEPARTMENTS.map((d) => d.id));
    for (const b of list) {
      for (const n of [b.outputRate, b.capacity, b.inventory, b.bufferUse, b.waitingMin]) {
        expect(Number.isFinite(n), b.departmentId).toBe(true);
        expect(n, b.departmentId).toBeGreaterThanOrEqual(0);
      }
      expect(b.bufferUse).toBeLessThanOrEqual(1);
      expect(b.starved + b.blocked).toBeLessThanOrEqual(b.machines);
      expect(b.note.length).toBeGreaterThan(0);
    }
  });
});
