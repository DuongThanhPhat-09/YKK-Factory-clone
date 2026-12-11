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
/** Steps until something holds, for at most a simulated day. */
function until(e: SimulationEngine, done: () => boolean): void {
  for (let i = 0; !done(); i++) {
    if (i > 5760) throw new Error('It did not happen within a simulated day');
    e.step();
  }
}
const flow = (e: SimulationEngine) => e.state.flow;
const batches = (e: SimulationEngine) => Object.values(flow(e).batches);

/** Everything the plant holds of one material: available, reserved by jobs, or being made. */
function held(e: SimulationEngine, mat: MaterialType): number {
  return batches(e)
    .filter((b) => b.mat === mat)
    .reduce((n, b) => n + b.qty + b.held, 0);
}

function checkInvariants(e: SimulationEngine): void {
  const f = flow(e);
  for (const b of BUFFERS) {
    const lots = f.lots[b.id]!.map((id) => f.batches[id]!);
    const level = e.state.buffers[b.id]!;
    expect(level).toBeCloseTo(
      lots.reduce((n, x) => n + x.qty, 0),
      6,
    );
    expect(level + e.flow.pending(b.id)).toBeLessThanOrEqual(b.capacity + 1e-6);
    for (const x of lots) {
      expect(x.qty).toBeGreaterThan(0);
      expect(x.status).toBe('WAITING');
      expect(bufferUsers.get(b.id)).toContain(x.at);
      expect(x.mat).toBe(bufferMaterial.get(b.id));
    }
  }
  // No batch is in two places.
  const places = [
    ...Object.values(f.lots).flat(),
    ...f.transports.map((t) => t.batch),
    ...Object.values(f.jobs).map((j) => j.out),
    ...Object.values(f.dock).flat(),
    ...f.truck.loaded,
    ...f.rejects.map((r) => r.id),
    ...WAREHOUSES.flatMap((w) => {
      const rt = e.state.warehouses[w.id]!;
      return [...rt.slots.flatMap((x) => (x ? [x.batch] : [])), ...(rt.current ? [rt.current.batch] : [])];
    }),
  ];
  expect(new Set(places).size).toBe(places.length);
  const reserved = new Map<string, number>();
  for (const j of Object.values(f.jobs))
    for (const i of j.inputs) reserved.set(i.batch, (reserved.get(i.batch) ?? 0) + i.qty);
  for (const b of Object.values(f.batches)) {
    expect(b.qty).toBeGreaterThanOrEqual(0);
    expect(b.held).toBeCloseTo(reserved.get(b.id) ?? 0, 5);
    if (!places.includes(b.id)) expect(b.held).toBeGreaterThan(0);
  }
}

describe('configuration', () => {
  it('covers every stage, buffer and material type', () => {
    for (const s of STAGES) {
      expect(BATCH_QTY[s.id], s.id).toBeGreaterThan(0);
      for (const r of s.recipes) {
        // A full job must fit into the stock it fills and can be fed from the stock it uses.
        expect(bufferById.get(r.output)!.capacity).toBeGreaterThanOrEqual(BATCH_QTY[s.id]!);
        for (const i of r.inputs)
          expect(bufferById.get(i.buffer)!.capacity / i.perUnit).toBeGreaterThanOrEqual(
            BATCH_QTY[s.id]! * MIN_BATCH,
          );
      }
    }
    for (const b of BUFFERS) {
      expect(materialById.get(bufferMaterial.get(b.id)!)!.unit, b.id).toBe(b.unit);
      expect(bufferUsers.get(b.id)!.length, b.id).toBeGreaterThan(0);
    }
    const used = new Set(BUFFERS.map((b) => bufferMaterial.get(b.id)));
    for (const m of MATERIALS) expect(used.has(m.id), m.id).toBe(true);
  });

  it('keeps transport paths continuous and their times plausible', () => {
    for (const s of STAGES)
      for (const m of MACHINES.filter((x) => x.stageId === s.id))
        for (const r of s.recipes)
          for (const to of bufferUsers.get(r.output)!) {
            const { path } = transportPath(m.id, to);
            expect(path.length).toBeGreaterThan(1);
            for (const p of path) expect(p.every(Number.isFinite)).toBe(true);
            const { minutes } = transportPlan(m.id, to);
            expect(minutes).toBeGreaterThanOrEqual(0.5);
            expect(minutes).toBeLessThan(20);
          }
  });
});

describe('units', () => {
  const weave = stageById.get('wvg-weave')!.recipes[0]!;
  it('converts output to input by the bill of materials', () => {
    expect(inputFor(weave, 'yarn-ready', 150)).toBeCloseTo(3);
    expect(inputFor(weave, 'yarn-ready', 150, 'm')).toBeCloseTo(3);
    expect(BOM.find((b) => b.stageId === 'wvg-weave')).toMatchObject({ inputUnit: 'kg', outputUnit: 'm' });
  });
  it('rejects a wrong unit, input or quantity', () => {
    expect(() => inputFor(weave, 'yarn-ready', 150, 'pcs')).toThrow(UnitError);
    expect(() => inputFor(weave, 'zinc-line', 150)).toThrow(UnitError);
    expect(() => inputFor(weave, 'yarn-ready', -1)).toThrow(UnitError);
    expect(() => inputFor(weave, 'yarn-ready', NaN)).toThrow(UnitError);
  });
  it('rounds to what a unit is counted in', () => {
    expect(roundQty(10.6, 'pcs')).toBe(11);
    expect(roundQty(10.6, 'pcs', 'floor')).toBe(10);
    expect(roundQty(1.23456, 'kg')).toBe(1.235);
  });
});

describe('inventory', () => {
  it('holds together over a day with random failures', () => {
    const e = fresh();
    for (let i = 0; i < 48; i++) {
      e.runFor(30);
      checkInvariants(e);
    }
  });
});
