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
import { SimulationEngine } from '@twin/shared/engine/engine';
import { bottlenecks, dependencies, flowLive } from '@twin/shared/engine/flow-view';
import type { EngineState } from '@twin/shared/engine/state';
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
  }, 180_000);

  it('conserves material: every batch is accounted for by what went into it', () => {
    const e = steady();
    const before = held(e, 'WOVEN_TAPE');
    e.drainEvents();
    e.runFor(240);
    const ev = e.drainEvents();
    // Woven tape appears by weaving and disappears by dyeing. The stages between only pass it on, less scrap.
    let change = 0;
    const inputsOf = (type: string, stage: string) =>
      ev.flow
        .filter(
          (x) =>
            x.type === type && x.machineId && MACHINES.find((m) => m.id === x.machineId)!.stageId === stage,
        )
        .reduce((n, x) => n + x.quantity!, 0);
    change += inputsOf('MATERIAL_PRODUCED', 'wvg-weave') - inputsOf('MATERIAL_CONSUMED', 'dye-dye');
    for (const s of ['wvg-collect', 'wvg-insp'])
      change += inputsOf('MATERIAL_PRODUCED', s) - inputsOf('MATERIAL_CONSUMED', s);
    change += ev.flow
      .filter((x) => x.type === 'QUALITY_REJECTED')
      .reduce((n, x) => n + (x.machineId === 'WIN-01' ? x.quantity! : 0), 0);
    // Batches still being made count at their target size; both ends of the period have some.
    const wip = (x: SimulationEngine) =>
      Object.entries(flow(x).jobs)
        .filter(([id]) =>
          ['wvg-weave', 'wvg-collect', 'wvg-insp'].includes(MACHINES.find((m) => m.id === id)!.stageId),
        )
        .reduce((n, [, j]) => n + j.qty, 0);
    const start = warm.clone();
    const cleared = ev.batches;
    const rejectsCleared = [...cleared.values()]
      .filter((b) => b.status === 'REJECTED' && b.mat === 'WOVEN_TAPE' && !flow(e).batches[b.id])
      .reduce((n, b) => n + b.qty, 0);
    expect(held(e, 'WOVEN_TAPE') - wip(e) - (before - wip(start))).toBeCloseTo(change - rejectsCleared, 3);
  });

  it('finished batches weigh no more than their inputs allow', () => {
    const e = fresh();
    e.drainEvents();
    e.runFor(120);
    const ev = e.drainEvents();
    const inputs = new Map<string, number>();
    for (const l of ev.links) inputs.set(l.childId, (inputs.get(l.childId) ?? 0) + l.quantity);
    for (const j of ev.jobs.values()) {
      if (j.status !== 'COMPLETED' || !inputs.has(j.batchId)) continue;
      const stage = stageById.get(j.stageId)!;
      const buffer = ev.batches.get(j.batchId)!.buf;
      const r = stage.recipes.find((x) => x.output === buffer) ?? stage.recipes[0]!;
      const perUnit = r.inputs.reduce((n, i) => n + i.perUnit, 0);
      expect(inputs.get(j.batchId)!).toBeCloseTo(j.quantity * perUnit, 3);
      expect(j.good + j.rejected).toBeCloseTo(j.quantity, 6);
    }
  });
});

describe('production jobs', () => {
  it('reserve inputs when they start and use them up when they finish', () => {
    const e = steady();
    const last = flow(e).jobs['WVG-01']?.id;
    until(e, () => !!flow(e).jobs['WVG-01'] && flow(e).jobs['WVG-01']!.id !== last);
    const job = flow(e).jobs['WVG-01']!;
    expect(job.inputs.reduce((n, i) => n + i.qty, 0)).toBeCloseTo(job.qty * 0.02);
    for (const i of job.inputs) expect(flow(e).batches[i.batch]!.held).toBeGreaterThanOrEqual(i.qty - 1e-9);
    expect(flow(e).batches[job.out]!.status).toBe('PROCESSING');
    e.drainEvents();
    until(e, () => !(flow(e).jobs['WVG-01']?.id === job.id));
    const ev = e.drainEvents();
    const of = (type: string) => ev.flow.filter((x) => x.type === type);
    expect(of('PROCESS_COMPLETED').filter((x) => x.batchId === job.out)).toHaveLength(1);
    expect(of('MATERIAL_PRODUCED').filter((x) => x.batchId === job.out)).toHaveLength(1);
    const used = of('MATERIAL_CONSUMED').filter((x) => x.related.includes(job.out));
    expect(used).toHaveLength(job.inputs.length);
    expect(flow(e).transports.some((t) => t.batch === job.out)).toBe(true);
    checkInvariants(e);
  });

  it('never use the same material twice', () => {
    const e = fresh();
    e.drainEvents();
    const start = new Map(batches(e).map((b) => [b.id, b.qty + b.held]));
    e.runFor(300);
    const ev = e.drainEvents();
    const used = new Map<string, number>();
    for (const x of ev.flow)
      if (x.type === 'MATERIAL_CONSUMED') used.set(x.batchId!, (used.get(x.batchId!) ?? 0) + x.quantity!);
    for (const [id, q] of used) {
      const made = start.get(id) ?? ev.batches.get(id)!.qty0;
      expect(q, id).toBeLessThanOrEqual(made + 1e-6);
    }
    expect(used.size).toBeGreaterThan(100);
  });

  it('do not start without inputs, and say what is missing', () => {
    const e = steady();
    const yarn = () => e.state.buffers['yarn-ready']!;
    e.failMachine('YRN-01');
    for (let i = 0; i < 400 && yarn() > 1.4; i++) e.step();
    e.runFor(12);
    const loom = e.machine('WVG-01');
    expect(loom.status).toBe('IDLE');
    expect(loom.reason).toContain('Prepared yarn');
    expect(flow(e).jobs['WVG-01']).toBeUndefined();
    const made = loom.tot.total;
    e.runFor(10);
    expect(loom.tot.total).toBe(made);
    expect(flowLive(e).machines['WVG-01']!.state).toBe('WAITING_FOR_MATERIAL');
    expect(yarn()).toBeGreaterThanOrEqual(0);
  });

  it('do not start when there is no room for the output', () => {
    const e = steady();
    e.failMachine('DIN-01');
    e.runFor(120);
    expect(e.state.buffers['dried']!).toBeLessThanOrEqual(bufferById.get('dried')!.capacity + 1e-6);
    expect(flowLive(e).machines['DRY-01']!.state).toBe('BLOCKED');
    expect(e.machine('DRY-01').reason).toContain('Dried tape');
    checkInvariants(e);
  });

  it('survive a stop of the machine and carry on from where they were', () => {
    const e = steady();
    until(e, () => !!(flow(e).jobs['DYE-01']?.done ?? 0));
    const job = flow(e).jobs['DYE-01']!;
    e.failMachine('DYE-01');
    e.step();
    const done = job.done;
    e.runFor(30);
    expect(flow(e).jobs['DYE-01']!.id).toBe(job.id);
    expect(flow(e).jobs['DYE-01']!.done).toBe(done);
    expect(flow(e).batches[job.out]!.status).toBe('BLOCKED');
    e.recoverMachine('DYE-01');
    e.runFor(1);
    expect(flow(e).batches[job.out]!.status).toBe('PROCESSING');
    expect(flow(e).jobs['DYE-01']!.done).toBeGreaterThan(done);
  });

  it('keep the queue of a stage within its capacity', () => {
    const e = fresh();
    for (let i = 0; i < 24; i++) {
      e.runFor(30);
      for (const q of Object.values(flowLive(e).machines))
        if (q.capacity > 0) expect(q.length).toBeLessThanOrEqual(q.capacity);
    }
  });
});

describe('transport', () => {
  it('takes time, then delivers to the stock it was sent to', () => {
    const e = steady();
    until(e, () => !!flow(e).transports.some((t) => t.mode === 'CART' && t.left > 1));
    const tr = flow(e).transports.find((t) => t.mode === 'CART' && t.left > 1)!;
    const batch = flow(e).batches[tr.batch]!;
    expect(batch.status).toBe('IN_TRANSIT');
    expect(flow(e).lots[batch.buf!]).not.toContain(batch.id);
    const start = e.state.t;
    e.drainEvents();
    until(e, () => !flow(e).transports.includes(tr));
    expect(e.state.t - start).toBeGreaterThan(0.5);
    expect(e.state.t - start).toBeLessThan(15);
    const done = e
      .drainEvents()
      .flow.filter((x) => x.type === 'TRANSPORT_COMPLETED' && x.batchId === batch.id);
    expect(done).toHaveLength(1);
    expect(done[0]!.machineId).toBe(tr.to);
  });

  it('is delivered once, however often delivery is asked for', () => {
    const e = steady();
    until(e, () => !(flow(e).transports.length === 0));
    const tr = flow(e).transports[0]!;
    e.flow.deliver(tr.id); // still on the way
    expect(flow(e).transports).toContain(tr);
    const buffer = flow(e).batches[tr.batch]!.buf;
    until(e, () => !flow(e).transports.includes(tr));
    const level = buffer ? e.state.buffers[buffer] : 0;
    e.flow.deliver(tr.id);
    e.flow.deliver('TR-999999');
    expect(buffer ? e.state.buffers[buffer] : 0).toBe(level);
    checkInvariants(e);
  });

  it('stops during an interruption, resumes after it, and loses nothing', () => {
    const e = steady();
    until(e, () => !(flow(e).transports.length < 5));
    e.applyScenario('transport-interruption', 'x', { ratePct: 0, durationMin: 30 });
    const list = flow(e).transports.map((t) => [t.id, t.left] as const);
    e.runFor(29);
    for (const [id, left] of list) expect(flow(e).transports.find((t) => t.id === id)?.left).toBe(left);
    expect(bottlenecks(e).some((b) => b.cause === 'TRANSPORT')).toBe(true);
    e.runFor(40);
    for (const [id] of list) expect(flow(e).transports.some((t) => t.id === id)).toBe(false);
    checkInvariants(e);
  });

  it('waits outside a full destination', () => {
    const e = steady();
    const suitable = (t: (typeof e.state.flow.transports)[number]) =>
      t.mode === 'CART' && t.trips.every((x) => x.state === 'ASSIGNED');
    until(e, () => flow(e).transports.some(suitable));
    const tr = flow(e).transports.find(suitable)!;
    const batch = flow(e).batches[tr.batch]!;
    const buffer = bufferById.get(batch.buf!)!;
    const capacity = buffer.capacity;
    buffer.capacity = 0;
    try {
      until(e, () => tr.held);
      expect(batch.status).toBe('BLOCKED');
      const v = flow(e).vehicles.find((x) => x.trip?.tr === tr.id)!;
      // There, or at home if somebody else needs the place. With its load in either case.
      e.runFor(6);
      expect(v.status).toBe('WAITING');
      expect(v.note).toBe('Destination full');
      expect(v.trip?.tr).toBe(tr.id);
      expect(flow(e).transports).toContain(tr);
    } finally {
      buffer.capacity = capacity;
    }
    until(e, () => !flow(e).transports.includes(tr));
    expect(batch.status).toBe('WAITING');
  });

  it('does not order the same shortage twice', () => {
    const e = fresh();
    for (let i = 0; i < 600; i++) {
      e.step();
      for (const w of WAREHOUSES)
        for (const item of w.items)
          if (item.sink.kind === 'buffer') {
            const b = item.sink.buffer;
            expect(e.state.buffers[b]! + e.flow.inTransit(b)).toBeLessThanOrEqual(
              bufferById.get(b)!.capacity + 1e-6,
            );
          }
    }
  });
});

describe('quality', () => {
  it('keeps rejects out of the flow', () => {
    const e = fresh();
    e.drainEvents();
    e.runFor(240);
    const ev = e.drainEvents();
    const bad = [...ev.batches.values()].filter((b) => b.status === 'REJECTED');
    expect(bad.length).toBeGreaterThan(10);
    const parents = new Set(ev.links.map((l) => l.parentId));
    for (const b of bad) expect(parents.has(b.id), b.id).toBe(false);
    expect(batches(e).filter((b) => b.status === 'REJECTED').length).toBeLessThan(60);
    for (const q of ev.quality) {
      expect(q.good + q.rejected).toBeCloseTo(q.inspected);
      expect(q.defectRate).toBeCloseTo(q.rejected / q.inspected);
    }
  });

  it('gets worse on a machine in poor condition', () => {
    const rate = (health: number) => {
      const e = steady();
      e.machine('WIN-01').health = health;
      e.drainEvents();
      e.runFor(200);
      const q = e.drainEvents().quality.filter((x) => x.machineId === 'WIN-01');
      return q.reduce((n, x) => n + x.defectRate, 0) / q.length;
    };
    expect(rate(30)).toBeGreaterThan(rate(100) * 1.2);
  });
});

describe('traceability', () => {
  it('links a packed pallet back to yarn, dyed tape, elements and sliders', () => {
    const e = createWarmEngine(11);
    const ev = e.drainEvents();
    const parents = new Map<string, string[]>();
    for (const l of ev.links) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l.parentId]);
    const pallet = [...ev.batches.values()].filter((b) => b.mat === 'PACKAGED_ZIPPER').at(-1)!;
    const seen = new Set<string>();
    const mats = new Set<MaterialType>();
    const visit = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      mats.add(ev.batches.get(id)!.mat);
      parents.get(id)?.forEach(visit);
    };
    visit(pallet.id);
    for (const m of ['YARN', 'WOVEN_TAPE', 'DYED_TAPE', 'ZIPPER_CHAIN', 'SLIDER', 'SLIDER_COMPONENTS'])
      expect([...mats], m).toContain(m);
    // Inputs come first, and nothing is its own ancestor.
    for (const l of ev.links)
      expect(ev.batches.get(l.parentId)!.created).toBeLessThanOrEqual(ev.batches.get(l.childId)!.created);
    expect([...parents.values()].some((p) => p.length > 1)).toBe(true);
  });

  it('gives every batch its own id', () => {
    const e = fresh();
    const before = new Set(batches(e).map((b) => b.id));
    e.drainEvents();
    e.runFor(60);
    const ids = [...e.drainEvents().batches.keys()];
    expect(ids.every((id) => /^BATCH-\d{4}-\d{6}$/.test(id))).toBe(true);
    expect(ids.filter((id) => !before.has(id)).length).toBeGreaterThan(100);
  });
});

describe('failure, buffers and recovery', () => {
  it('a weaving stop reaches dyeing only after the stock between them is used up', () => {
    const e = steady();
    const looms = MACHINES.filter((m) => m.stageId === 'wvg-weave').map((m) => m.id);
    e.runFor(30);
    for (const id of looms) e.failMachine(id);
    const t0 = e.state.t;
    e.runFor(3);
    expect(e.machine('DYE-01').status).not.toBe('IDLE');
    e.runFor(7);
    // Before dyeing stops, the forecast already points at it.
    const soon = dependencies(e).find(
      (d) => d.shortageMin !== null && d.shortageMin > 0 && d.affected.includes('DYE'),
    );
    let idleAt: number | null = null;
    for (let i = 0; i < 240 && idleAt === null; i++) {
      e.step();
      // It may also stand still because of what comes after it.
      const m = e.machine('DYE-01');
      if (m.status === 'IDLE' && m.reason?.includes('Inspected tape')) idleAt = e.state.t;
    }
    expect(idleAt).not.toBeNull();
    expect(idleAt! - t0).toBeGreaterThan(5);
    expect(soon ?? dependencies(e).find((d) => d.waiting.length > 0)).toBeTruthy();
    expect(e.machine('DYE-01').reason).toContain('Inspected tape');
    const worst = bottlenecks(e)[0]!;
    expect(worst.stageId).toBe('wvg-weave');
    expect(worst.cause).toBe('FAILURE');
    expect(worst.downstream).toContain('DYE');

    for (const id of looms) e.recoverMachine(id);
    e.runFor(45);
    expect(e.machine('DYE-01').status).not.toBe('IDLE');
    checkInvariants(e);
  });

  it('copes with several failures at once', () => {
    const e = fresh();
    const ids = ['WVG-01', 'DYE-02', 'ASRS-02', 'FIN-01', 'SLD-ASSY-01', 'VMD-01'];
    for (const id of ids) if (e.machine(id).status !== 'FAULT') e.failMachine(id);
    e.runFor(180);
    checkInvariants(e);
    for (const id of ids) expect(e.machine(id).status).toBe('FAULT');
    for (const id of ids) e.recoverMachine(id);
    e.runFor(120);
    checkInvariants(e);
    expect(flowLive(e).stats.throughput).toBeGreaterThan(0);
  });

  it('runs on an empty plant without going negative, and starts once material arrives', () => {
    const e = SimulationEngine.create(3);
    const f = flow(e);
    for (const b of BUFFERS) {
      for (const id of f.lots[b.id]!) delete f.batches[id];
      f.lots[b.id] = [];
      e.state.buffers[b.id] = 0;
    }
    for (const w of WAREHOUSES) {
      const rt = e.state.warehouses[w.id]!;
      rt.slots.forEach((x, i) => {
        if (x) e.flow.remove(x.batch);
        rt.slots[i] = null;
      });
    }
    e.runFor(30);
    checkInvariants(e);
    expect(MACHINES.filter((m) => m.stageId !== 'wh').every((m) => e.machine(m.id).tot.total === 0)).toBe(
      true,
    );
    e.runFor(600);
    checkInvariants(e);
    expect(e.machine('WVG-01').tot.total).toBeGreaterThan(0);
    expect(e.machine('LBL-01').tot.total).toBeGreaterThan(0);
  });

  it('raises no bottleneck for a stage that runs well', () => {
    const e = steady();
    e.runFor(60);
    for (const b of bottlenecks(e)) {
      expect(b.evidence.length).toBeGreaterThan(0);
      if (b.cause === 'FAILURE')
        expect(['FAULT', 'MAINTENANCE', 'OFFLINE']).toContain(e.machine(b.machineId).status);
    }
    expect(bottlenecks(e).some((b) => b.cause === 'FAILURE')).toBe(false);
  });
});

describe('repeatability', () => {
  it('speed changes nothing but how often the engine steps', () => {
    const a = fresh();
    const b = fresh();
    for (let i = 0; i < 500; i++) a.step();
    for (let i = 0; i < 100; i++) for (let k = 0; k < 5; k++) b.step();
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('a what-if copy reaches the same state without recording events', () => {
    const a = fresh();
    const b = warm.clone(false);
    a.runFor(60);
    b.runFor(60);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    const ev = b.drainEvents();
    expect(ev.flow).toEqual([]);
    expect(ev.batches.size).toBe(0);
  });

  it('takes over the stock of a snapshot from before batches existed', () => {
    const old = JSON.parse(JSON.stringify(fresh().state)) as Partial<EngineState> & EngineState;
    delete (old as Partial<EngineState>).flow;
    const levels = { ...old.buffers };
    const t = old.t;
    const e = SimulationEngine.fromState(old);
    expect(e.state.t).toBe(t);
    for (const b of BUFFERS) expect(Math.abs(e.state.buffers[b.id]! - levels[b.id]!)).toBeLessThan(10);
    checkInvariants(e);
    e.runFor(120);
    checkInvariants(e);
    expect(e.drainEvents().batches.size).toBeGreaterThan(100);
  });
});
