import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';

/**
 * The doors, by event rather than by time: the receiving door of F1 sees its first vehicle a while into the day (the
 * first delivery), so a check of all doors over a fixed short window tells nothing of it. Run until each door has been
 * used, and look at it then.
 */
describe('every door, at its first use', () => {
  it('opens fully for the vehicle, and closes again once it is through', () => {
    const e = SimulationEngine.create(undefined, true);
    const first = new Map<string, number>();
    const closedAfter = new Set<string>();
    const notOpen: string[] = [];
    for (let m = 0; m < 240 && closedAfter.size < 6; m += 0.25) {
      e.runFor(0.25);
      for (const d of e.flow.fleet.doorsLive()) {
        if (d.sensors.threshold.length && d.open < 0.999) notOpen.push(`${d.id} ${d.open.toFixed(2)}`);
        if (d.open > 0.99 && !first.has(d.id)) first.set(d.id, e.state.t);
        if (first.has(d.id) && d.state === 'CLOSED') closedAfter.add(d.id);
      }
    }
    expect(notOpen).toEqual([]);
    expect([...closedAfter].sort()).toEqual(['F1-E', 'F1-S', 'F2-E', 'F2-W', 'F3-S', 'F3-W']);
    // The doors between floors and the yard are in use from the start; the receiving door only when the first delivery
    // comes, at about 52 simulated minutes: a window shorter than that cannot see it open.
    for (const id of ['F1-E', 'F2-E', 'F2-W', 'F3-S', 'F3-W']) expect(first.get(id)).toBeLessThan(5);
    expect(first.get('F1-S')).toBeGreaterThan(30);
    expect(first.get('F1-S')).toBeLessThan(90);
  });
});
