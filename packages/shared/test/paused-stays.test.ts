import { describe, expect, it } from 'vitest';
import { MACHINES } from '../src';
import { SimulationEngine } from '../src/engine/engine';

const control = { running: true, speed: 1 };
const status = (e: SimulationEngine, id: string) => e.live(control, 0).machines[id]!.status;

describe('a machine an operator has paused stays paused', () => {
  it('through maintenance that falls due: the maintenance waits until it is started again', () => {
    const e = SimulationEngine.create(undefined, true);
    e.runFor(30);
    const id = MACHINES.find((m) => m.stageId !== 'wh' && status(e, m.id) === 'RUNNING')!.id;
    e.pauseMachine(id);
    const task = e.createTask({
      machineId: id,
      title: 'Lubrication',
      type: 'PREVENTIVE',
      dueMinute: e.live(control, 0).t + 1,
      durationMin: 10,
      autoStart: true,
      notes: null,
    } as never);
    e.runFor(5);
    expect(status(e, id)).toBe('PAUSED');
    e.resumeMachine(id);
    e.runFor(1);
    expect(status(e, id)).toBe('MAINTENANCE');
    e.completeTask(task.id);
  });

  it('through a scenario that breaks machines of its stage, which breaks the others', () => {
    const e = SimulationEngine.create(undefined, true);
    e.runFor(30);
    const looms = MACHINES.filter((m) => m.stageId === 'wvg-weave').map((m) => m.id);
    e.pauseMachine(looms[0]!);
    e.applyScenario('weaving-failure', 'Weaving failure', { durationMin: 30, count: 3 });
    expect(status(e, looms[0]!)).toBe('PAUSED');
    expect(looms.slice(1, 3).map((id) => status(e, id))).toEqual(['FAULT', 'FAULT']);
    e.clearScenario();
    expect(status(e, looms[0]!)).toBe('PAUSED');
    e.resumeMachine(looms[0]!);
    expect(status(e, looms[0]!)).toBe('RUNNING');
  });

  it('for as long as the factory runs, at any speed, and with no change of its job', () => {
    const e = SimulationEngine.create(undefined, true);
    e.runFor(30);
    const id = MACHINES.find((m) => m.stageId !== 'wh' && status(e, m.id) === 'RUNNING')!.id;
    const before = e.live(control, 0).flow.machines[id]?.job?.progress ?? null;
    e.pauseMachine(id);
    for (let i = 0; i < 5; i++) e.runFor(60);
    expect(status(e, id)).toBe('PAUSED');
    expect(e.live(control, 0).flow.machines[id]?.job?.progress ?? null).toBe(before);
  });
});
