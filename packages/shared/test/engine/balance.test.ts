import { BASE_DEMAND, DEPARTMENTS, WAREHOUSES } from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { balance } from '@twin/shared/engine/balance';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { dependencies, flowLive } from '@twin/shared/engine/flow-view';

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

describe('tape and chain storage', () => {
  it('stores and hands out whole pallets, and holds what came in less what went out', () => {
    const e = fresh();
    const w = WAREHOUSES.find((x) => x.id === 'WH2')!;
    const count = (id: string) => e.state.warehouses.WH2!.slots.filter((x) => x?.item === id).length;
    const start = Object.fromEntries(w.items.map((i) => [i.id, count(i.id)]));
    const moved: Record<string, number> = {};
    for (let i = 0; i < 12; i++) {
      e.runFor(30);
      for (const m of e.drainEvents().movements) {
        if (m.warehouseId !== 'WH2') continue;
        moved[m.itemId] = (moved[m.itemId] ?? 0) + (m.direction === 'INBOUND' ? 1 : -1);
        expect(m.quantity).toBe(w.items.find((x) => x.id === m.itemId)!.palletQty);
      }
    }
    const crane = e.state.warehouses.WH2!.current;
    for (const item of w.items) {
      // A pallet on the crane is out of its slot, but not yet counted as gone.
      const lifted = crane?.itemId === item.id && crane.direction === 'OUTBOUND' ? 1 : 0;
      expect(count(item.id) + lifted, item.id).toBe(start[item.id]! + (moved[item.id] ?? 0));
    }
  });
});
