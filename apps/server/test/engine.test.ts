import { bufferById, BUFFERS, MACHINES, WAREHOUSES } from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';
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
  it('never stores more than the warehouse holds', () => {
    const e = fresh();
    // Checked every hour of a day. A store may run empty for a while when what comes after it takes all there is.
    const most = new Map<string, number>();
    for (let hour = 0; hour < 24; hour++) {
      e.runFor(60);
      for (const w of WAREHOUSES) {
        const used = e.state.warehouses[w.id]!.slots.filter(Boolean).length;
        expect(used).toBeLessThanOrEqual(w.bays * w.levels * 2);
        most.set(w.id, Math.max(most.get(w.id) ?? 0, used));
      }
    }
    for (const w of WAREHOUSES) expect(most.get(w.id)).toBeGreaterThan(0);
  });
  it('stays productive over two simulated days', () => {
    const e = fresh();
    e.runFor(2880);
    const k = e.live({ running: true, speed: 1 }, 1).kpis.site;
    expect(k.achievement).toBeGreaterThan(0.6);
    expect(k.oee).toBeGreaterThan(0.6);
    // Two days of traffic planned vehicle by vehicle take a while, more so next to the other test files.
  }, 180_000);
});

describe('failure and recovery', () => {
  it('stops output, raises a critical alarm and records downtime', () => {
    const e = fresh();
    const before = e.machine('WVG-01').tot.total;
    e.failMachine('WVG-01');
    e.runFor(20);
    const m = e.machine('WVG-01');
    expect(m.status).toBe('FAULT');
    expect(m.tot.total).toBe(before);
    expect(m.vibration).toBeLessThan(0.1);
    expect(alarmsFor(e, 'WVG-01').some((a) => a.severity === 'CRITICAL' && a.status === 'ACTIVE')).toBe(true);
    const ev = e.drainEvents();
    expect([...ev.downtime.values()].some((d) => d.machineId === 'WVG-01' && d.endMinute === null)).toBe(
      true,
    );
  });

  it('acknowledging does not fix the machine or resolve the alarm', () => {
    const e = fresh();
    e.failMachine('WVG-01');
    const alarm = alarmsFor(e, 'WVG-01')[0]!;
    e.acknowledgeAlarm(alarm.id);
    e.runFor(120);
    expect(e.machine('WVG-01').status).toBe('FAULT');
    expect(alarmsFor(e, 'WVG-01')[0]!.status).toBe('ACKNOWLEDGED');
    expect(() => e.acknowledgeAlarm(alarm.id)).toThrow(/already acknowledged/);
  });

  it('recovery resumes output, resolves the alarm and closes downtime', () => {
    const e = fresh();
    e.failMachine('WVG-01');
    e.runFor(10);
    e.drainEvents();
    e.recoverMachine('WVG-01');
    const before = e.machine('WVG-01').tot.total;
    e.runFor(3);
    expect(e.machine('WVG-01').tot.total).toBeGreaterThan(before);
    expect(alarmsFor(e, 'WVG-01').filter((a) => a.severity === 'CRITICAL')).toEqual([]);
    const ev = e.drainEvents();
    expect([...ev.alarms.values()].some((a) => a.machineId === 'WVG-01' && a.status === 'RESOLVED')).toBe(
      true,
    );
    const closed = [...ev.downtime.values()].find((d) => d.machineId === 'WVG-01')!;
    expect(closed.endMinute! - closed.startMinute).toBeCloseTo(10);
  });

  it('a stage-wide stop starves the next stage, which restarts after recovery', () => {
    const e = fresh();
    const dryers = ['DRY-01', 'DRY-02'];
    for (const id of dryers) e.failMachine(id);
    e.runFor(25);
    expect(e.machine('DIN-01').status).toBe('IDLE');
    expect(e.machine('DIN-01').reason).toContain('Dried tape');
    expect(alarmsFor(e, 'DIN-01').some((a) => a.code === 'MAT-SHORT')).toBe(true);
    for (const id of dryers) e.recoverMachine(id);
    e.runFor(15);
    expect(e.machine('DIN-01').status).not.toBe('IDLE');
    expect(alarmsFor(e, 'DIN-01').some((a) => a.code === 'MAT-SHORT')).toBe(false);
  });

  it('lowers department and machine OEE', () => {
    const e = fresh();
    const control = fresh();
    e.failMachine('WVG-01');
    e.runFor(45);
    control.runFor(45);
    expect(e.machineLive('WVG-01').oee).toBeLessThan(0.5);
    const dept = (x: SimulationEngine) => x.live({ running: true, speed: 1 }, 1).kpis.departments['WVG']!;
    expect(dept(e).oee).toBeLessThan(dept(control).oee);
    // The department's own output falls once the stock between its machines has been used up.
    e.runFor(120);
    control.runFor(120);
    expect(dept(e).output).toBeLessThan(dept(control).output);
  });

  it('warnings keep running, slower', () => {
    const e = fresh();
    e.warnMachine('DYE-01');
    e.runFor(10);
    expect(e.machine('DYE-01').status).toBe('WARNING');
    expect(e.machine('DYE-01').temperature).toBeGreaterThan(95);
    expect(e.machine('DYE-01').rate).toBeGreaterThan(0);
    expect(e.machine('DYE-01').rate).toBeLessThan(35);
  });

  it('rejects impossible commands', () => {
    const e = fresh();
    expect(() => e.recoverMachine('WVG-01')).toThrow();
    e.failMachine('WVG-01');
    expect(() => e.failMachine('WVG-01')).toThrow();
    expect(() => e.failMachine('NOPE')).toThrow(/Unknown/);
  });
});

describe('maintenance', () => {
  it('runs scheduled work automatically and restores health', () => {
    const e = fresh();
    e.machine('DYE-01').health = 50;
    const task = e.createTask({
      machineId: 'DYE-01',
      title: 'Service',
      type: 'PREVENTIVE',
      dueMinute: e.state.t + 5,
      durationMin: 15,
      autoStart: true,
      notes: '',
    });
    e.runFor(8);
    expect(e.machine('DYE-01').status).toBe('MAINTENANCE');
    const planned = e.machine('DYE-01').tot.planned;
    e.runFor(5);
    expect(e.machine('DYE-01').tot.planned).toBe(planned); // planned stops do not count against availability
    e.runFor(10);
    expect(e.machine('DYE-01').status).not.toBe('MAINTENANCE');
    expect(e.machine('DYE-01').health).toBeGreaterThan(99);
    expect(e.state.tasks[task.id]).toBeUndefined();
  });
});

describe('scenario lab', () => {
  it('leaves the live engine untouched', () => {
    const e = fresh();
    const before = JSON.stringify(e.state);
    compareScenario(e, 'weaving-failure', {});
    expect(JSON.stringify(e.state)).toBe(before);
  });
  it('is reproducible', () => {
    expect(compareScenario(fresh(), 'dyeing-downtime', {})).toEqual(
      compareScenario(fresh(), 'dyeing-downtime', {}),
    );
  });
  const worse: [string, Record<string, unknown>][] = [
    ['dyeing-downtime', { count: 4, durationMin: 360 }],
    ['weaving-failure', { count: 6, durationMin: 360 }],
    ['coil-bottleneck', { ratePct: 10, durationMin: 480 }],
    ['slider-failure', { count: 2, durationMin: 360 }],
    ['packing-congestion', { ratePct: 30, durationMin: 360 }],
    ['warehouse-delay', { slowdown: 10, durationMin: 480 }],
    ['material-shortage', { itemId: 'raw-yarn', stockPct: 0, durationMin: 480 }],
  ];
  it.each(worse)('%s reduces packed output', (id, params) => {
    const r = compareScenario(fresh(), id, { ...params, horizonMin: 600 });
    expect(r.scenario.packed).toBeLessThan(r.baseline.packed * 0.98);
  });
  it('severity scales the impact', () => {
    const mild = compareScenario(fresh(), 'packing-congestion', { ratePct: 90, durationMin: 240 });
    const severe = compareScenario(fresh(), 'packing-congestion', { ratePct: 10, durationMin: 240 });
    expect(severe.scenario.packed).toBeLessThan(mild.scenario.packed);
  });
  it('higher demand raises the backlog, while output stays at what the plant can make', () => {
    // The plant runs at its capacity already: more orders wait, and output moves only by a few percent either way with
    // how the work happens to be scheduled (measured from -3.8 % to +2 % on V3.3 and V3.4 over several demands).
    const r = compareScenario(fresh(), 'demand-increase', { demandPct: 60, durationMin: 480 });
    expect(r.scenario.packed).toBeGreaterThan(r.baseline.packed * 0.95);
    expect(r.scenario.backlog).toBeGreaterThan(r.baseline.backlog);
  });
  it('clearing a live scenario recovers the machines it broke', () => {
    const e = fresh();
    e.applyScenario('weaving-failure', 'x', { count: 2, durationMin: 60 });
    expect(e.machine('WVG-02').status).toBe('FAULT');
    e.clearScenario();
    expect(e.machine('WVG-02').status).toBe('RUNNING');
  });
});

describe('insights', () => {
  it('flags a starved stage, a hot machine and a stopped bottleneck with evidence', () => {
    const e = fresh();
    e.warnMachine('VMD-01');
    for (const id of ['DRY-01', 'DRY-02']) e.failMachine(id);
    e.runFor(25);
    const list = generateInsights(e);
    expect(list.some((i) => i.rule === 'sensor' && i.machineIds.includes('VMD-01'))).toBe(true);
    expect(list.some((i) => i.rule === 'starved' && i.machineIds.includes('DIN-01'))).toBe(true);
    expect(list.some((i) => i.rule === 'bottleneck' && i.machineIds.includes('DRY-01'))).toBe(true);
    for (const i of list) expect(i.evidence.length).toBeGreaterThan(0);
  });
});
