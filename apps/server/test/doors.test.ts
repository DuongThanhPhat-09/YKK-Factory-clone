import {
  cargoAt,
  DOOR_WIDTH,
  type DoorDef,
  DOORS,
  type FlowLive,
  sampleTimes,
  vehicleAt,
  VEHICLES,
  type VehicleType,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { flowLive } from '../src/engine/flow-view';
import { TICK_MIN } from '../src/engine/state';

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const doors = (e: SimulationEngine) => e.state.flow.doors!;

/** Whether the footprint of a vehicle reaches into the opening of a door: across the wall line, within its width. */
function inDoorway(d: DoorDef, x: number, z: number, heading: number, type: VehicleType): boolean {
  const [L, W] = VEHICLES[type].size;
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const corners = [
    [L / 2, W / 2],
    [L / 2, -W / 2],
    [-L / 2, W / 2],
    [-L / 2, -W / 2],
  ].map(([a, b]) => [x + a! * c - b! * s, z + a! * s + b! * c] as const);
  const across = d.side === 'south' ? 1 : 0;
  const wall = d.side === 'south' ? d.z : d.x;
  const along = d.side === 'south' ? d.x : d.z;
  const off = corners.map((p) => p[across]! - wall);
  if (Math.max(...off) < -0.25 || Math.min(...off) > 0.25) return false;
  const side = corners.map((p) => p[1 - across]! - along);
  return Math.max(...side) > -DOOR_WIDTH / 2 && Math.min(...side) < DOOR_WIDTH / 2;
}

interface Seen {
  /** Samples with a vehicle in a doorway. */
  inside: number;
  /** Of these, with the door less than fully open. */
  notOpen: number;
  /** Samples with two vehicles in one doorway. */
  shared: number;
}

/** Runs for some ticks and checks, at every sample the web app draws, that doorways are only passed when open. */
function watch(e: SimulationEngine, ticks: number, each?: (live: FlowLive) => void): Seen {
  const seen: Seen = { inside: 0, notOpen: 0, shared: 0 };
  flowLive(e);
  e.flow.fleet.clearTrails();
  for (let i = 0; i < ticks; i++) {
    e.step();
    const live = flowLive(e);
    e.flow.fleet.clearTrails();
    each?.(live);
    for (const t of sampleTimes(live)) {
      const open = live.doors.map((d) => cargoAt(d.motion, t, d.open));
      const count = DOORS.map(() => 0);
      for (const v of live.vehicles) {
        const [x, y, z, h] = v.motion.length > 0 ? vehicleAt(v, t) : [...v.position, v.heading];
        if (y! > 4) continue;
        DOORS.forEach((d, k) => {
          if (!inDoorway(d, x!, z!, h!, v.type)) return;
          seen.inside++;
          count[k]!++;
          if (open[k]! < 0.999) seen.notOpen++;
        });
      }
      seen.shared += count.filter((n) => n > 1).length;
    }
  }
  return seen;
}

/** Times at which vehicles are planned to leave the doorway of a door, one for each time one goes through. */
function through(e: SimulationEngine, k: number): Map<string, number> {
  const fleet = e.flow.fleet as unknown as {
    crossingsOf(v: unknown, step: unknown): { door: number; enter: number; leave: number }[];
  };
  const out = new Map<string, number>();
  for (const v of e.state.flow.vehicles)
    for (const step of v.steps)
      for (const c of fleet.crossingsOf(v, step))
        if (c.door === k && c.leave > e.state.flow.clock) out.set(`${v.id} ${c.enter}`, c.leave);
  return out;
}

describe('automatic doors', () => {
  it('are open before a vehicle reaches the doorway, stay open while it passes, and let one through at a time', () => {
    const e = fresh();
    const seen = watch(e, 240);
    expect(seen.inside).toBeGreaterThan(200);
    expect(seen.notOpen).toBe(0);
    expect(seen.shared).toBe(0);
  });

  it('keep the same rules with transport slowed down', () => {
    const e = fresh();
    e.applyScenario('transport-interruption', 'x', { ratePct: 50, durationMin: 60 });
    const seen = watch(e, 160);
    expect(seen.inside).toBeGreaterThan(50);
    expect(seen.notOpen).toBe(0);
    expect(seen.shared).toBe(0);
  });
});
