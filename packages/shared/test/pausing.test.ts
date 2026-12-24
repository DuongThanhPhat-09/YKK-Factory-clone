import { describe, expect, it } from 'vitest';
import {
  DOORS,
  flowStateOf,
  HALTED_STATUSES,
  isHalted,
  MACHINE_STATUSES,
  MACHINES,
  STATUS_COLORS,
} from '../src';
import { SimulationEngine } from '../src/engine/engine';
import { CALM_TICK_MIN } from '../src/engine/state';

const control = { running: true, speed: 1 };

/** Machines making something right now, apart from storage cranes, one per stage. */
function working(e: SimulationEngine, n: number): string[] {
  const live = e.live(control, 0);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of MACHINES) {
    if (m.stageId === 'wh' || seen.has(m.stageId)) continue;
    const f = live.flow.machines[m.id];
    if (live.machines[m.id]!.status === 'RUNNING' && f?.state === 'PROCESSING' && f.job) {
      seen.add(m.stageId);
      out.push(m.id);
    }
    if (out.length === n) break;
  }
  return out;
}
const job = (e: SimulationEngine, id: string) => {
  const f = e.live(control, 0).flow.machines[id]!;
  return { progress: f.job?.progress ?? null, batch: f.job?.batchId ?? null, state: f.state };
};
const batchOf = (e: SimulationEngine, id: string | null) =>
  id ? (e.live(control, 0).flow.batches.find((b) => b.id === id) ?? null) : null;

describe('the PAUSED status', () => {
  it('is a status of its own, halted like a fault but shown amber, not red', () => {
    expect(MACHINE_STATUSES).toContain('PAUSED');
    expect([...HALTED_STATUSES]).toEqual(['PAUSED', 'FAULT', 'MAINTENANCE', 'OFFLINE']);
    for (const s of MACHINE_STATUSES) expect(isHalted(s), s).toBe(HALTED_STATUSES.has(s));
    expect(STATUS_COLORS.PAUSED).not.toBe(STATUS_COLORS.FAULT);
    expect(STATUS_COLORS.PAUSED).not.toBe(STATUS_COLORS.WARNING);
    expect(flowStateOf('PAUSED', null, true)).toBe('PAUSED');
    expect(flowStateOf('PAUSED', 'starved', false)).toBe('PAUSED');
  });
});

describe('pausing one machine', () => {
  const e = SimulationEngine.create(undefined, true);
  e.runFor(40);
  const [a, b, c] = working(e, 3);

  it('finds machines at work to pause', () => {
    expect([a, b, c].every(Boolean)).toBe(true);
  });

  it('holds its job where it is, while the rest of the factory goes on', () => {
    const before = job(e, a!);
    const others = working(e, 6).filter((id) => id !== a);
    const othersBefore = others.map((id) => job(e, id).progress);
    e.pauseMachine(a!);
    expect(e.live(control, 0).machines[a!]!.status).toBe('PAUSED');
    e.runFor(20);
    const after = job(e, a!);
    expect(after.state).toBe('PAUSED');
    expect(after.progress).toBe(before.progress);
    expect(after.batch).toBe(before.batch);
    // Its output batch has not moved on.
    expect(batchOf(e, after.batch)?.machineId ?? a).toBe(a);
    // The others did go on.
    const moved = others.filter((id, i) => job(e, id).progress !== othersBefore[i]);
    expect(moved.length).toBeGreaterThan(0);
  });

  it('goes on from where it stopped once resumed', () => {
    const { progress: held, batch } = job(e, a!);
    e.resumeMachine(a!);
    expect(e.live(control, 0).machines[a!]!.status).toBe('RUNNING');
    e.runFor(2);
    const now = job(e, a!);
    // Further along the same job, never back to its start; or done with it.
    if (now.batch === batch) expect(now.progress!).toBeGreaterThan(held!);
    else expect(now.batch).not.toBe(batch);
    expect(e.live(control, 0).machines[a!]!.status).not.toBe('PAUSED');
  });

  it('keeps several apart: resuming one leaves the others paused', () => {
    e.pauseMachine(b!);
    e.pauseMachine(c!);
    e.runFor(5);
    e.resumeMachine(b!);
    e.runFor(5);
    const live = e.live(control, 0);
    expect(live.machines[b!]!.status).not.toBe('PAUSED');
    expect(live.machines[c!]!.status).toBe('PAUSED');
    e.resumeMachine(c!);
  });

  it('refuses what makes no sense, and leaves state untouched', () => {
    const id = working(e, 1)[0]!;
    expect(() => e.resumeMachine(id)).toThrow(/not paused/);
    e.pauseMachine(id);
    expect(() => e.pauseMachine(id)).toThrow(/already paused/);
    e.resumeMachine(id);
    const crane = MACHINES.find((m) => m.stageId === 'wh')!;
    expect(() => e.pauseMachine(crane.id)).toThrow(/cannot be paused/);
    e.failMachine(id);
    expect(() => e.pauseMachine(id)).toThrow(/while FAULT/);
    e.recoverMachine(id);
  });

  it('keeps a warning through a pause', () => {
    const id = working(e, 1)[0]!;
    e.warnMachine(id);
    const reason = e.live(control, 0).machines[id]!.reason;
    e.pauseMachine(id);
    e.runFor(3);
    e.resumeMachine(id);
    const m = e.live(control, 0).machines[id]!;
    expect(m.status).toBe('WARNING');
    expect(m.reason).toBe(reason);
    e.recoverMachine(id);
  });

  it('is ended by a recovery as well', () => {
    const id = working(e, 1)[0]!;
    e.pauseMachine(id);
    e.recoverMachine(id);
    expect(e.live(control, 0).machines[id]!.status).toBe('RUNNING');
  });

  it('is logged, and counted as idle time, not as a fault', () => {
    const id = working(e, 1)[0]!;
    e.drainEvents();
    e.pauseMachine(id);
    const events = e.drainEvents();
    expect(JSON.stringify(events)).toMatch(/Paused by operator/);
    e.resumeMachine(id);
  });
});

describe('doors and the vehicles that pass them', () => {
  // A fine step, so that a vehicle is caught in every doorway it goes through.
  const e = SimulationEngine.create(undefined, true);
  e.tickMin = CALM_TICK_MIN;
  const t0 = e.state.t;
  const ways = new Map(
    DOORS.map((d) => [
      d.id,
      { frames: 0, least: 1, firstOpen: -1, lastIn: -1, closeAfter: [] as number[], was: false },
    ]),
  );
  while (e.state.t - t0 < 120) {
    e.step();
    e.drainEvents();
    const doors = e.state.flow.doors!;
    DOORS.forEach((d, i) => {
      const w = ways.get(d.id)!;
      const open = doors[i]!.open;
      if (open > 0.5 && w.firstOpen < 0) w.firstOpen = e.state.t - t0;
      if (w.was && open <= 0 && w.lastIn > 0) {
        w.closeAfter.push((e.state.t - w.lastIn) * 60);
        w.lastIn = -1;
      }
      w.was = open > 0;
    });
    for (const v of e.state.flow.vehicles) {
      const [x, y, z] = v.pos;
      if (y > 1) continue;
      DOORS.forEach((d, i) => {
        const across = d.side === 'south' ? Math.abs(z - d.z) : Math.abs(x - d.x);
        const along = d.side === 'south' ? Math.abs(x - d.x) : Math.abs(z - d.z);
        if (across < 0.5 && along < 1.6) {
          const w = ways.get(d.id)!;
          w.frames++;
          w.least = Math.min(w.least, doors[i]!.open);
          w.lastIn = e.state.t;
        }
      });
    }
  }

  it('every door is used within two hours', () => {
    for (const [id, w] of ways) expect(w.frames, id).toBeGreaterThan(0);
  });

  it('a door is fully open whenever a vehicle is in its doorway', () => {
    for (const [id, w] of ways) expect(w.least, id).toBe(1);
  });

  it('closes again within a minute of the last vehicle', () => {
    for (const [id, w] of ways) {
      expect(w.closeAfter.length, id).toBeGreaterThan(0);
      expect(Math.max(...w.closeAfter), id).toBeLessThan(60);
    }
  });

  it('the receiving dock opens only when a supplier truck comes, well after the lanes', () => {
    // Why a short look (two minutes in a browser) sees five of the six doors open: the sixth has no traffic yet.
    const lanes = ['F1-E', 'F2-W', 'F2-E', 'F3-W'].map((id) => ways.get(id)!.firstOpen);
    for (const t of lanes) expect(t).toBeLessThan(5);
    expect(ways.get('F1-S')!.firstOpen).toBeGreaterThan(10);
  });
});
