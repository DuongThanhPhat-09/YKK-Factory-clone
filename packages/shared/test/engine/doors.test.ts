import {
  cargoAt,
  clears,
  DOOR_FAULT_IDS,
  DOOR_WIDTH,
  type DoorDef,
  DOORS,
  FLEET,
  type FlowLive,
  sampleTimes,
  sensorsAt,
  vehicleAt,
  VEHICLES,
  type VehicleType,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { flowLive } from '@twin/shared/engine/flow-view';
import { TICK_MIN } from '@twin/shared/engine/state';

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

  it('report a state that agrees with how far they are open, and close only after the hold time', () => {
    const e = fresh();
    const states = DOORS.map(() => new Set<string>());
    const lastOpen = DOORS.map(() => -Infinity);
    for (let i = 0; i < 240; i++) {
      const before = doors(e).map((d) => d.open);
      e.step();
      doors(e).forEach((d, k) => {
        states[k]!.add(d.state);
        if (d.state === 'CLOSED') expect(d.open).toBe(0);
        if (d.state === 'OPEN') expect(d.open).toBe(1);
        if (d.open >= 1) lastOpen[k] = e.state.flow.clock;
        // It starts closing no sooner than the hold time after the last vehicle has gone.
        if (d.open < before[k]! && before[k] === 1) {
          const last = d.passes.at(-1) ?? -Infinity;
          expect(e.state.flow.clock - last).toBeGreaterThan(DOORS[k]!.holdMin - TICK_MIN - 1e-6);
        }
      });
    }
    // Every door in use goes through its whole cycle.
    const cycled = states.filter((s) => ['OPENING', 'OPEN', 'CLOSING', 'CLOSED'].every((x) => s.has(x)));
    expect(cycled.length).toBeGreaterThanOrEqual(3);
  });

  it('hold still while transport is stopped, with every vehicle', () => {
    const e = fresh();
    for (let i = 0; i < 4; i++) e.step();
    e.applyScenario('transport-interruption', 'x', { ratePct: 0, durationMin: 30 });
    const open = doors(e).map((d) => d.open);
    const where = e.state.flow.vehicles.map((v) => [...v.pos]);
    e.runFor(10);
    expect(doors(e).map((d) => d.open)).toEqual(open);
    expect(e.state.flow.vehicles.map((v) => [...v.pos])).toEqual(where);
  });

  it('out of service: nobody goes through, the transports that need it say so, and it works again once recovered', () => {
    const e = fresh();
    const id = 'F2-E';
    const k = DOORS.findIndex((d) => d.id === id);
    for (let i = 0; i < 20; i++) e.step();
    const at = e.state.flow.clock;
    const planned = () => through(e, k);
    const before = planned();
    e.setDoorFault(id, 'MOTOR_FAILURE');
    expect(doors(e)[k]!.state).toBe('FAULT');
    // Most stop short and find another way. Vehicles cannot back up: one with nowhere to stop where it would not block
    // another for good passes as planned. Nobody else does.
    const after = planned();
    expect(before.size).toBeGreaterThan(2);
    expect(after.size).toBeLessThan(before.size);
    const last = Math.max(at, ...after.values());
    e.runFor(30);
    const passed = doors(e)[k]!.passes.filter((t) => t > at + 1e-6);
    expect(passed.length).toBeLessThanOrEqual(after.size);
    // A pass is counted at the end of the part of a tick it falls in.
    expect(passed.filter((t) => t > last + 0.05)).toEqual([]);
    expect(planned().size).toBe(0);
    const blocked = e.state.flow.transports.filter((t) => t.note?.includes('out of service'));
    expect(blocked.length).toBeGreaterThan(0);
    expect(doors(e)[k]!.state).toBe('FAULT');

    e.setDoorFault(id, null);
    const back = e.state.flow.clock;
    e.runFor(15);
    expect(doors(e)[k]!.passes.filter((t) => t > back).length).toBeGreaterThan(0);
    expect(e.state.flow.transports.filter((t) => t.note?.includes('out of service'))).toEqual([]);
    // No vehicle is left marked as having no way: one that went home meanwhile takes loads again.
    e.runFor(15);
    expect(e.state.flow.vehicles.filter((v) => v.blocked?.note.includes('out of service'))).toEqual([]);
  });

  it('refuse commands that make no sense', () => {
    const e = fresh();
    expect(() => e.setDoorFault('NOPE', 'MOTOR_FAILURE')).toThrow('Unknown door');
    expect(() => e.setDoorFault('F1-E', null)).toThrow('in service');
    e.setDoorFault('F1-E', 'MOTOR_FAILURE');
    expect(() => e.setDoorFault('F1-E', 'MOTOR_FAILURE')).toThrow('already');
  });

  it('run the same way every time', () => {
    const run = () => {
      const e = fresh();
      e.runFor(20);
      return JSON.stringify(doors(e));
    };
    expect(run()).toBe(run());
  });
});

describe('door faults, interlock and sensors', () => {
  const k = DOORS.findIndex((d) => d.id === 'F2-E');

  it('a failed sensor opens the door fully and keeps it so; the other faults leave the leaves where they are', () => {
    for (const kind of DOOR_FAULT_IDS) {
      const e = fresh();
      for (let i = 0; i < 7; i++) e.step();
      e.setDoorFault('F2-E', kind);
      const door = () => doors(e)[k]!;
      expect(door().fault).toBe(kind);
      let was = door().open;
      for (let i = 0; i < 20; i++) {
        e.step();
        expect(door().state).toBe('FAULT');
        // Leaves only move to open: a failed door never closes on anybody.
        expect(door().open).toBeGreaterThanOrEqual(was);
        if (kind !== 'SENSOR_FAILURE' && !door().release?.length) expect(door().open).toBe(was);
        was = door().open;
      }
      if (kind === 'SENSOR_FAILURE') expect(door().open).toBe(1);
      e.setDoorFault('F2-E', null);
      expect(door().fault).toBeNull();
      expect(door().release ?? []).toEqual([]);
      e.runFor(5);
      expect(door().state).not.toBe('FAULT');
    }
  });

  it('nobody is ever in a doorway that a failed door does not clear, at any moment drawn', () => {
    let inside = 0;
    for (const [d, def] of DOORS.entries())
      for (const kind of DOOR_FAULT_IDS)
        for (const off of [0, 5]) {
          const e = fresh();
          for (let i = 0; i < off; i++) e.step();
          e.setDoorFault(def.id, kind);
          flowLive(e);
          e.flow.fleet.clearTrails();
          for (let i = 0; i < 25; i++) {
            e.step();
            const live = flowLive(e);
            e.flow.fleet.clearTrails();
            const door = live.doors[d]!;
            for (const t of sampleTimes(live)) {
              const open = cargoAt(door.motion, t, door.open);
              for (const v of live.vehicles) {
                const [x, y, z, h] = v.motion.length > 0 ? vehicleAt(v, t) : [...v.position, v.heading];
                if (y! > 4 || !inDoorway(def, x!, z!, h!, v.type)) continue;
                inside++;
                expect(clears(def, open, v.type), `${def.id} ${kind} +${off} ${v.id} open ${open}`).toBe(
                  true,
                );
              }
            }
          }
        }
    expect(inside).toBeGreaterThan(0);
  }, 120_000);

  it('the sensors see each vehicle come up, go through and drive away, and the door is open while one is in it', () => {
    const e = fresh();
    const order = new Map<string, string[]>();
    const seen = { approach: 0, threshold: 0, exit: 0 };
    const ids = new Set(e.state.flow.vehicles.map((v) => v.id));
    for (let i = 0; i < 240; i++) {
      e.step();
      const live = flowLive(e);
      e.flow.fleet.clearTrails();
      live.doors.forEach((door, d) => {
        for (const zone of ['approach', 'threshold', 'exit'] as const)
          for (const id of door.sensors[zone]) {
            expect(ids.has(id)).toBe(true);
            seen[zone]++;
            const key = `${DOORS[d]!.id} ${id}`;
            const was = order.get(key) ?? [];
            if (was.at(-1) !== zone) order.set(key, [...was, zone]);
          }
        // BLOCKED is a door held fully open by what stands in it.
        if (door.sensors.threshold.length > 0) expect(['OPEN', 'OPENING', 'BLOCKED']).toContain(door.state);
        if (door.sensors.threshold.length > 0 && door.state !== 'OPENING') expect(door.open).toBe(1);
      });
    }
    expect(Math.min(seen.approach, seen.threshold, seen.exit)).toBeGreaterThan(0);
    // Each pass goes approach, threshold, exit, in that order (a pass may start or end outside the run).
    const rank = { approach: 0, threshold: 1, exit: 2 };
    let full = 0;
    for (const zones of order.values()) {
      const passes: string[][] = [[]];
      for (const z of zones) {
        const cur = passes.at(-1)!;
        if (cur.length > 0 && rank[z as keyof typeof rank] <= rank[cur.at(-1) as keyof typeof rank])
          passes.push([z]);
        else cur.push(z);
      }
      full += passes.filter((p) => p.join() === 'approach,threshold,exit').length;
    }
    expect(full).toBeGreaterThan(5);
  });

  it('opens again when a vehicle comes up while it is closing', () => {
    const e = fresh();
    let reopened = 0;
    let prev = doors(e).map((d) => d.state);
    for (let i = 0; i < 400; i++) {
      e.step();
      const live = flowLive(e);
      e.flow.fleet.clearTrails();
      live.doors.forEach((door, d) => {
        if (prev[d] !== 'CLOSING' || door.state === 'CLOSING' || door.state === 'CLOSED') return;
        reopened++;
        // Somebody came up to it during the tick: a quick one may even have gone through and on by its end.
        const { from, to } = live.window;
        expect(
          door.zones.some((z) => z.sense <= to && z.leave >= from),
          DOORS[d]!.id,
        ).toBe(true);
      });
      prev = live.doors.map((d) => d.state);
    }
    expect(reopened).toBeGreaterThan(0);
  });

  it('send what the sensors see over the whole message, so that it is shown with the door as drawn', () => {
    const e = fresh();
    const types = new Map(FLEET.map((v) => [v.id, v.type]));
    let checked = 0;
    for (let i = 0; i < 120; i++) {
      e.step();
      const live = flowLive(e);
      e.flow.fleet.clearTrails();
      live.doors.forEach((door, d) => {
        const end = sensorsAt(door.zones, door.standing, live.window.to);
        for (const zone of ['approach', 'threshold', 'exit'] as const)
          expect(new Set(end[zone]), `${door.id} ${zone}`).toEqual(new Set(door.sensors[zone]));
        for (const t of sampleTimes(live)) {
          const open = cargoAt(door.motion, t, door.open);
          for (const id of sensorsAt(door.zones, door.standing, t).threshold) {
            checked++;
            expect(clears(DOORS[d]!, open, types.get(id)!), `${door.id} ${id} ${t}`).toBe(true);
          }
        }
      });
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('never closes on a vehicle in the doorway', () => {
    const e = fresh();
    for (let i = 0; i < 240; i++) {
      const before = doors(e).map((d) => d.open);
      e.step();
      const live = flowLive(e);
      e.flow.fleet.clearTrails();
      live.doors.forEach((door, d) => {
        if (door.sensors.threshold.length > 0)
          expect(door.open, DOORS[d]!.id).toBeGreaterThanOrEqual(before[d]!);
      });
    }
  });
});
