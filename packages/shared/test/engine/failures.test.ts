import { beforeAll, describe, expect, it } from 'vitest';
import type { SimulationEngine } from '../../src/engine/engine';
import { createSettledEngine } from './warm';

let warm: SimulationEngine;
beforeAll(() => {
  warm = createSettledEngine();
});
const fresh = () => warm.clone();
const alarmsFor = (e: SimulationEngine, id: string) =>
  Object.values(e.state.alarms).filter((a) => a.machineId === id);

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

describe('a scenario', () => {
  it('that is cleared recovers the machines it broke', () => {
    const e = fresh();
    e.applyScenario('weaving-failure', 'x', { count: 2, durationMin: 60 });
    expect(e.machine('WVG-02').status).toBe('FAULT');
    e.clearScenario();
    expect(e.machine('WVG-02').status).toBe('RUNNING');
  });
});
