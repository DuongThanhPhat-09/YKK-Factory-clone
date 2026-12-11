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

  it('takes its figures from the machines and the plan', () => {
    const e = fresh();
    e.runFor(60);
    // Packing is asked for what customers order.
    expect(of(e, 'PCK').demand).toBeCloseTo(BASE_DEMAND, 1);
    // A warehouse moves pallets: its output is what its crane did.
    for (const w of WAREHOUSES) {
      const c = e.window(w.machineId);
      const b = of(e, w.id);
      expect(b.unit).toBe('mov');
      expect(b.inventory).toBe(e.state.warehouses[w.id]!.slots.filter((x) => x !== null).length);
      expect(b.outputRate).toBeGreaterThan(0);
      expect(b.outputRate * 60).toBeLessThanOrEqual(c.good + 1);
    }
  });

  it('follows a shortage down the line', () => {
    const e = fresh();
    e.applyScenario('material-shortage', 'x', { itemId: 'raw-yarn', stockPct: 0, durationMin: 480 });
    e.runFor(150);
    const weaving = of(e, 'WVG');
    expect(weaving.flags).toContain('SHORTAGE');
    expect(weaving.inputs.find((i) => i.buffer === 'yarn-line')!.shortageMin).toBe(0);
    e.runFor(60);
    expect(of(e, 'WVG').flags).toContain('STARVED');
    expect(of(e, 'DYE').flags).toContain('STARVED');
  });

  it('says when a department cannot keep up because its machines are down', () => {
    const e = fresh();
    e.applyScenario('dyeing-downtime', 'x', { count: 4, durationMin: 360 });
    e.runFor(5);
    const dyeing = of(e, 'DYE');
    expect(dyeing.capacity).toBeLessThan(dyeing.demand! * 0.9);
    expect(dyeing.flags.some((f) => f === 'BOTTLENECK' || f === 'UNDER_CAPACITY')).toBe(true);
  });
});
