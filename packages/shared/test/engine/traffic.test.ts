import {
  fleetById,
  HANDLING_MIN,
  LIFT_MIN,
  LIFT_TOTAL_MIN,
  liftPhases,
  liftRide,
  liftTopSpeed,
  machineById,
  type Point3,
  stopPlace,
  toWorld,
  VEHICLES,
  type VehicleType,
  sampleTimes,
  vehicleAt,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { AGE_M, URGENT_M } from '@twin/shared/engine/fleet-parts';
import { flowLive } from '@twin/shared/engine/flow-view';
import {
  type EngineState,
  type StepRt,
  TICK_MIN,
  type TransportRt,
  type VehicleRt,
} from '@twin/shared/engine/state';
import { EVER, type Pose, schedule, type Slot, Timetable, touches } from '@twin/shared/engine/traffic';

// ------------------------------------------------------------------ the rules, on their own

const R = 0.5;
const STEP_MIN = 0.1;
/** A way over a floor, one metre and a tenth of a minute from point to point. */
const way = (...points: [number, number][]): Pose[] =>
  points.map(([x, z], i) => ({
    areas: [{ level: 1, x0: x, z0: z, x1: x, z1: z, r: R }],
    next: i < points.length - 1 ? STEP_MIN : 0,
  }));
const line = (x0: number, z0: number, x1: number, z1: number): [number, number][] => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]);
};
type Times = { arrive: number[]; leave: number[] };
const slots = (poses: Pose[], t: Times): Slot[] =>
  poses.map((p, i) => ({ ...p.areas[0]!, from: t.arrive[i]! - STEP_MIN, to: t.leave[i]! + STEP_MIN }));
const book = (table: Timetable, v: number, poses: Pose[], start = 0): Times => {
  const t = schedule(table, v, poses, start, 0);
  expect(t).not.toBeNull();
  table.set(v, slots(poses, t!));
  return t!;
};
/** Smallest distance between two vehicles at any time, up to when both have arrived. */
function closest(a: [Pose[], Times], b: [Pose[], Times]): number {
  const at = ([poses, t]: [Pose[], Times], now: number): [number, number] => {
    for (let i = 0; i < poses.length; i++) {
      const { x0, z0 } = poses[i]!.areas[0]!;
      if (now <= t.leave[i]!) return [x0, z0];
      const n = poses[i + 1]!.areas[0]!;
      if (now < t.arrive[i + 1]!) {
        const k = (now - t.leave[i]!) / (t.arrive[i + 1]! - t.leave[i]!);
        return [x0 + (n.x0 - x0) * k, z0 + (n.z0 - z0) * k];
      }
    }
    throw new Error();
  };
  let min = Infinity;
  const end = Math.max(a[1].arrive.at(-1)!, b[1].arrive.at(-1)!);
  for (let now = 0; now <= end; now += 0.01) {
    const [p, q] = [at(a, now), at(b, now)];
    min = Math.min(min, Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  return min;
}
const waits = (t: Times) => t.leave.slice(0, -1).reduce((n, x, i) => n + x - t.arrive[i]!, 0);

describe('timetables', () => {
  it('reserve a crossing for one vehicle at a time', () => {
    const table = new Timetable();
    const a = way(...line(-5, 0, 5, 0), [5, 3], [5, 6], [5, 9]);
    const b = way(...line(0, -5, 0, 5), [-3, 5], [-6, 5]);
    const ta = book(table, 0, a);
    const tb = book(table, 1, b);
    expect(waits(ta)).toBeCloseTo(0);
    expect(waits(tb)).toBeGreaterThan(0);
    expect(closest([a, ta], [b, tb])).toBeGreaterThanOrEqual(2 * R - 0.01);
  });

  it('keep a distance between vehicles that follow each other', () => {
    const table = new Timetable();
    const a = way(...line(0, 0, 12, 0));
    const b = way(...line(-2, 0, 10, 0));
    const ta = book(table, 0, a);
    // The one in front is slower.
    const slow = a.map((p) => ({ ...p, next: p.next * 2 }));
    const ts = schedule(new Timetable(), 0, slow, 0, 0)!;
    table.set(0, slots(slow, ts));
    const tb = book(table, 1, b);
    expect(ta.arrive.at(-1)).toBeLessThan(ts.arrive.at(-1)!);
    expect(closest([slow, ts], [b, tb])).toBeGreaterThanOrEqual(2 * R - 0.01);
    // It is held up, but only as much as needed.
    expect(tb.arrive.at(-1)).toBeLessThan(ts.arrive.at(-1)! + 0.5);
  });

  it('let vehicles that meet in a narrow passage go through one after the other', () => {
    const table = new Timetable();
    // Both end beyond where the other one starts.
    const a = way([-6, 3], ...line(-6, 0, 6, 0), [6, -3]);
    const b = way([6, 3], ...line(6, 0, -6, 0), [-6, -3]);
    const ta = book(table, 0, a);
    const tb = book(table, 1, b);
    expect(closest([a, ta], [b, tb])).toBeGreaterThanOrEqual(2 * R - 0.01);
    // The second one waits outside.
    expect(tb.leave[0]).toBeGreaterThan(1);
  });

  it('never end in a ring of vehicles that wait for each other', () => {
    const table = new Timetable();
    // Four vehicles that each want to get to where the next one is, and on.
    const corner: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    const off: [number, number][] = [
      [-3, 0],
      [4, -3],
      [7, 4],
      [0, 7],
    ];
    const ways = corner.map((_, i) => {
      const [p, q] = [corner[i]!, corner[(i + 1) % 4]!];
      return way(
        off[i]!,
        p,
        ...line(p[0], p[1], q[0], q[1]).slice(1),
        corner[(i + 2) % 4]!,
        [
          [10, 4],
          [0, 10],
          [-6, 0],
          [4, -6],
        ][i] as [number, number],
      );
    });
    const times = ways.map((w, i) => book(table, i, w));
    for (let i = 0; i < 4; i++) expect(times[i]!.arrive.at(-1)).toBeLessThan(10);
  });

  it('make a vehicle wait until a stop is free, and say no if that is never', () => {
    const table = new Timetable();
    const to = way(...line(0, 0, 8, 0));
    const here = { level: 1, x0: 8, z0: 0, x1: 8, z1: 0, r: R };
    table.set(1, [{ ...here, from: -EVER, to: 5 }]);
    const t = schedule(table, 0, to, 0, 0)!;
    expect(t.arrive.at(-1)).toBeGreaterThanOrEqual(5);
    // It drives up and waits there, not at the start.
    expect(t.arrive[5]).toBeLessThan(1);
    table.set(1, [{ ...here, from: -EVER, to: EVER }]);
    expect(schedule(table, 0, to, 0, 0)).toBeNull();
  });

  it('do not hold up who was there first', () => {
    const table = new Timetable();
    const a = way(...line(-5, 0, 5, 0));
    const ta = book(table, 0, a);
    book(table, 1, way(...line(0, -5, 0, -2)));
    expect(schedule(table, 0, a, 0, 0)!.arrive).toEqual(ta.arrive);
  });

  it('are the same whatever was booked and dropped before', () => {
    const one = new Timetable();
    const two = new Timetable();
    book(two, 3, way(...line(0, -5, 0, 5)));
    two.set(3, []);
    const a = way(...line(-5, 0, 5, 0));
    expect(book(one, 0, a)).toEqual(book(two, 0, a));
  });

  it('find exactly what a comparison with every booking finds, however large the areas', () => {
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const slot = (): Slot => {
      const [x, z] = [rnd() * 60, rnd() * 25];
      const long = rnd() > 0.6 ? 12 : 2;
      return {
        level: rnd() > 0.8 ? 2 : 1,
        x0: x,
        z0: z,
        x1: x + rnd() * long,
        z1: z + rnd() * long,
        r: 0.25 + Math.abs(rnd()) * 2,
        from: Math.abs(rnd()) * 10,
        to: 10 + Math.abs(rnd()) * 10,
      };
    };
    const table = new Timetable();
    const all: (Slot & { v: number })[] = [];
    for (let v = 0; v < 40; v++) {
      const slots = Array.from({ length: 20 }, slot);
      table.set(v, slots);
      all.push(...slots.map((x) => ({ ...x, v })));
    }
    // Replaced bookings must be gone from every square they were in.
    for (let v = 0; v < 40; v += 3) {
      const slots = Array.from({ length: 10 }, slot);
      table.set(v, slots);
      for (let i = all.length - 1; i >= 0; i--) if (all[i]!.v === v) all.splice(i, 1);
      all.push(...slots.map((x) => ({ ...x, v })));
    }
    for (let q = 0; q < 300; q++) {
      const a = slot();
      const now = Math.abs(rnd()) * 15;
      const got: string[] = [];
      table.query(99, a, now, (from, to, v) => got.push(`${v}:${from}:${to}`));
      const want = all.filter((h) => h.to >= now && touches(h, a)).map((h) => `${h.v}:${h.from}:${h.to}`);
      expect(got.sort()).toEqual(want.sort());
    }
  });
});

// ------------------------------------------------------------------ the fleet

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(11);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const flow = (e: SimulationEngine) => e.state.flow;

/** Whether two vehicles overlap, seen from above, at given positions. */
function overlap(a: [string, number[]], b: [string, number[]]): boolean {
  const box = ([id, [x, , z, h]]: [string, number[]]) => {
    const { size } = VEHICLES[fleetById.get(id)!.type];
    return { x: x!, z: z!, c: Math.cos(h!), s: Math.sin(h!), l: size[0] / 2, w: size[1] / 2 };
  };
  const [p, q] = [box(a), box(b)];
  const ext = (o: typeof p, ux: number, uz: number) =>
    o.l * Math.abs(o.c * ux + o.s * uz) + o.w * Math.abs(o.c * uz - o.s * ux);
  return [
    [p.c, p.s],
    [-p.s, p.c],
    [q.c, q.s],
    [-q.s, q.c],
  ].every(
    ([ux, uz]) => Math.abs((q.x - p.x) * ux! + (q.z - p.z) * uz!) < ext(p, ux!, uz!) + ext(q, ux!, uz!),
  );
}

/** Looks at every position that the web app is sent. */
function watch(e: SimulationEngine, ticks: number, perMessage = 1): number {
  const fleet = e.flow.fleet;
  fleet.clearTrails();
  let hits = 0;
  for (let i = 0; i < ticks; i += perMessage) {
    const before = new Map(flow(e).vehicles.map((v) => [v.id, [...v.pos, v.heading]]));
    for (let k = 0; k < perMessage; k++) e.step();
    const live = flowLive(e);
    for (const t of sampleTimes(live)) {
      const at = live.vehicles.map((v): [string, number[]] => [
        v.id,
        v.motion.length > 0 ? vehicleAt(v, t).slice(0, 4) : before.get(v.id)!,
      ]);
      for (let a = 0; a < at.length; a++)
        for (let b = a + 1; b < at.length; b++) {
          const [p, q] = [at[a]![1], at[b]![1]];
          if (Math.abs(p[0]! - q[0]!) > 3.5 || Math.abs(p[2]! - q[2]!) > 3.5 || Math.abs(p[1]! - q[1]!) > 1.8)
            continue;
          if (overlap(at[a]!, at[b]!)) hits++;
        }
    }
    fleet.clearTrails();
  }
  return hits;
}

const lost = (e: SimulationEngine) =>
  flow(e).vehicles.filter(
    (v) => v.trip && !v.steps.some((x) => x.kind === 'work' && x.what === 'UNLOAD' && !x.done),
  );

describe('collisions', () => {
  it('never happen', () => {
    expect(watch(fresh(), 480)).toBe(0);
  });

  it('never happen at five times the speed', () => {
    expect(watch(fresh(), 240, 5)).toBe(0);
  });

  it('never happen when a door goes out of service and comes back, and nothing stays stuck', () => {
    for (const id of ['F2-E', 'F1-E', 'F3-S']) {
      const e = fresh();
      for (let i = 0; i < 12; i++) e.step();
      e.setDoorFault(id, 'MOTOR_FAILURE');
      expect(watch(e, 120), id).toBe(0);
      e.setDoorFault(id, null);
      expect(watch(e, 120), id).toBe(0);
      // Everything moves again: no vehicle is left blocked, and loads get collected.
      expect(
        flow(e)
          .vehicles.filter((v) => v.blocked)
          .map((v) => v.id),
        id,
      ).toEqual([]);
      const waiting = flow(e).transports.filter((t) => t.trips.every((x) => x.state === 'WAITING'));
      expect(
        waiting.every((t) => e.state.t - t.started < 20),
        id,
      ).toBe(true);
    }
  });

  it('never happen while vehicles sort themselves out after machines were moved', () => {
    const e = fresh();
    e.setLayout([{ machineId: 'WVG-05', x: -2, z: -1, rotation: 0 }]);
    expect(watch(e, 120)).toBe(0);
  });
});

describe('jams', () => {
  it('dissolve by themselves, even when every vehicle has stopped where it happened to be', () => {
    const e = fresh();
    // What happens when no timetable fits any more.
    const fleet = e.flow.fleet as unknown as { stopAll(): void };
    const before = flow(e).vehicles.map((v) => [...v.pos]);
    fleet.stopAll();
    expect(flow(e).vehicles.map((v) => v.pos)).toEqual(before);
    expect(lost(e).length).toBeGreaterThan(5);
    expect(watch(e, 60)).toBe(0);
    e.runFor(20);
    const stuck = flow(e).vehicles.filter((v) => v.status === 'BLOCKED' || v.waited > 15);
    expect(stuck.map((v) => v.id)).toEqual([]);
    expect(lost(e).length).toBeLessThan(5);
  });

  it('hold nobody up for good', () => {
    const e = fresh();
    for (let i = 0; i < 720; i++) {
      e.step();
      for (const v of flow(e).vehicles) {
        expect(v.status, `${v.id}: ${v.note}`).not.toBe('BLOCKED');
        expect(v.waited, v.id).toBeLessThan(25);
      }
    }
  });
});

describe('stops', () => {
  const working = (e: SimulationEngine) =>
    flow(e).vehicles.flatMap((v) => {
      const step = v.steps.find(
        (x): x is Extract<StepRt, { kind: 'work' }> =>
          x.kind === 'work' && x.what !== 'STAY' && x.t0 <= flow(e).clock && x.t1 > flow(e).clock,
      );
      return step ? [{ v, step }] : [];
    });

  it('serve one vehicle at a time, which stands right there', () => {
    const e = fresh();
    let seen = 0;
    for (let i = 0; i < 300; i++) {
      e.step();
      const places = new Set<string>();
      for (const { v, step } of working(e)) {
        const tr = flow(e).transports.find((t) => t.id === step.tr)!;
        const [machine, side] = step.what === 'LOAD' ? [tr.from, 'out' as const] : [tr.to, 'in' as const];
        const at = toWorld(stopPlace(machine, side, e.state.layout));
        expect(Math.hypot(v.pos[0] - at[0], v.pos[2] - at[2])).toBeLessThan(0.05);
        expect(step.t1 - step.t0).toBeCloseTo(HANDLING_MIN);
        expect(v.speed).toBe(0);
        expect(places.has(`${machine}:${side}`)).toBe(false);
        places.add(`${machine}:${side}`);
        seen++;
      }
      for (const s of e.flow.fleet.stations()) {
        expect(s.queue).not.toContain(s.vehicleId);
        expect(machineById.has(s.machineId) || s.machineId === 'DOCK').toBe(true);
        for (const id of s.queue) expect(s.expected).toContain(id);
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('keep their order: nobody is served before who was expected earlier', () => {
    const e = fresh();
    for (let i = 0; i < 200; i++) {
      const due = new Map(e.flow.fleet.stations().map((s) => [s.id, s]));
      e.step();
      for (const s of e.flow.fleet.stations()) {
        const was = due.get(s.id);
        if (!s.vehicleId || !was || was.vehicleId === s.vehicleId || !was.expected.includes(s.vehicleId))
          continue;
        const ahead = was.expected.slice(0, was.expected.indexOf(s.vehicleId));
        // Those that were ahead have been served, or go somewhere else now.
        for (const id of ahead) expect(s.queue.slice(1)).not.toContain(id);
      }
    }
  });
});

describe('cargo', () => {
  it('is in exactly one place at any time', () => {
    const e = fresh();
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      e.step();
      for (const tr of flow(e).transports) {
        const c = e.flow.fleet.custody(tr);
        const all = tr.trips.reduce((n, t) => n + t.n, 0);
        expect(Math.min(c.source, c.vehicles, c.destination)).toBeGreaterThanOrEqual(0);
        expect(c.source + c.vehicles + c.destination).toBe(all);
        if (c.vehicles > 0) moved++;
      }
      // A load belongs to one vehicle, and a vehicle carries one load.
      const trips = flow(e).vehicles.flatMap((v) => [v.trip, v.next].filter((x) => x != null));
      const keys = trips.map((t) => `${t.tr}:${t.n}`);
      expect(new Set(keys).size).toBe(keys.length);
      for (const tr of flow(e).transports)
        tr.trips.forEach((t, n) => {
          const taken = t.state === 'ASSIGNED' || t.state === 'LOADED';
          expect(keys.includes(`${tr.id}:${n}`), `${tr.id}:${n} ${t.state}`).toBe(taken);
        });
    }
    expect(moved).toBeGreaterThan(100);
  });

  it('is on board when loading is over, and off when unloading is', () => {
    const e = fresh();
    const seen = { load: 0, unload: 0 };
    let before = new Map<string, number>();
    for (let i = 0; i < 200; i++) {
      e.step();
      const live = flowLive(e).vehicles;
      for (const v of live) {
        const was = before.get(v.id) ?? v.aboard;
        if (v.aboard > was) {
          seen.load++;
          expect(v.status === 'LOADING' || v.aboard === v.containers, v.id).toBe(true);
        }
        if (v.aboard < was) seen.unload++;
      }
      before = new Map(live.map((v) => [v.id, v.aboard]));
    }
    expect(seen.load).toBeGreaterThan(20);
    expect(seen.unload).toBeGreaterThan(20);
  });
});

describe('lifts', () => {
  const rides = (e: SimulationEngine, id: string) =>
    flow(e)
      .vehicles.flatMap((v) =>
        v.steps.flatMap((x) => (x.kind === 'lift' && x.buildingId === id ? [{ v, step: x }] : [])),
      )
      .sort((p, q) => p.step.t0 - q.step.t0);

  it('are booked for one vehicle after the other, with time to get to the right floor', () => {
    const e = fresh();
    let pairs = 0;
    for (let i = 0; i < 300; i++) {
      e.step();
      for (const id of ['F2', 'F3']) {
        const list = rides(e, id).filter((r) => r.step.t1 > flow(e).clock);
        for (let k = 1; k < list.length; k++) {
          const [a, b] = [list[k - 1]!.step, list[k]!.step];
          const empty = Math.abs(a.path[4]![1] - b.path[0]![1]) > 0.1 ? LIFT_MIN : 0;
          expect(b.t0 - a.t1).toBeGreaterThanOrEqual(empty - 1e-6);
          pairs++;
        }
      }
    }
    expect(pairs).toBeGreaterThan(100);
  });

  it('carry a vehicle only with the platform at its height, and never move with the way open', () => {
    const e = fresh();
    const phases = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const before = flow(e).lifts.map((l) => l.y);
      e.step();
      flow(e).lifts.forEach((l, k) => {
        phases.add(l.phase);
        if (l.phase === 'IDLE') expect(Math.abs(l.y - before[k]!)).toBeLessThan(9);
        if (l.phase !== 'MOVING' || !l.vehicle) return;
        const v = flow(e).vehicles.find((x) => x.id === l.vehicle)!;
        expect(v.pos[1]).toBeCloseTo(l.y);
      });
    }
    expect([...phases].sort()).toEqual(expect.arrayContaining(['BOARDING', 'IDLE', 'LEAVING', 'MOVING']));
  });

  it('are driven on and off no faster than the vehicle drives, and the vehicle stands still on the moving platform', () => {
    const e = fresh();
    const seen = new Map<string, { type: VehicleType; path: Point3[]; heading: number }>();
    for (let i = 0; i < 400 && seen.size < 8; i++) {
      e.step();
      for (const v of flow(e).vehicles)
        for (const x of v.steps)
          if (x.kind === 'lift')
            seen.set(`${fleetById.get(v.id)!.type} ${x.path.flat().join()}`, {
              type: fleetById.get(v.id)!.type,
              path: x.path,
              heading: x.heading,
            });
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
    for (const { type, path, heading } of seen.values()) {
      const ph = liftPhases(path);
      expect(ph.total).toBeCloseTo(LIFT_TOTAL_MIN, 9);
      expect(liftTopSpeed(path)).toBeLessThanOrEqual(VEHICLES[type].speed);
      const dt = 0.0005;
      let top = 0;
      for (let t = 0; t + dt <= ph.total; t += dt) {
        const [a, b] = [liftRide(path, heading, t), liftRide(path, heading, t + dt)];
        const flat = Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) / dt;
        top = Math.max(top, flat);
        // Carried: from the gate shutting to its opening, it stands on the platform and only the platform moves.
        if (t >= ph.shut && t + dt <= ph.open) {
          expect(flat).toBe(0);
          expect(b.heading).toBe(a.heading);
          expect(a.pos[1]).toBe(a.y);
          expect(a.phase).toBe('MOVING');
        }
        // It turns round only once the platform has stopped and the gate is open.
        if (Math.abs(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading))) > 1e-9)
          expect(t < ph.board || t + dt > ph.open).toBe(true);
        expect(a.pos[1]).toBe(a.y);
      }
      expect(top).toBeLessThanOrEqual(VEHICLES[type].speed * 1.001);
      // Starts where it waits, ends at the gate above facing out.
      const [s, f] = [liftRide(path, heading, 0), liftRide(path, heading, ph.total)];
      expect(s.pos).toEqual([path[0]![0], path[0]![1], path[0]![2]]);
      for (let k = 0; k < 3; k++) expect(f.pos[k]).toBeCloseTo(path[4]![k]!, 9);
      expect(liftRide(path, heading, ph.board / 2).phase).toBe('BOARDING');
      expect(liftRide(path, heading, (ph.turned + ph.total) / 2).phase).toBe('LEAVING');
    }
  });
});

describe('who carries what', () => {
  it('goes to the load that is nearest, counting urgency and age, and no load waits for ever', () => {
    const e = fresh();
    type Candidate = { v: VehicleRt; floorId: string; start: { at: Point3 } };
    const fleet = e.flow.fleet as unknown as {
      send(tr: TransportRt, idle: Candidate[]): void;
      serves(v: VehicleRt, tr: TransportRt, source: unknown, floorId: string): boolean;
      approach(c: Candidate, at: Point3): number;
    };
    const send = fleet.send.bind(fleet);
    const cost = (tr: TransportRt, idle: Candidate[]) => {
      const source = stopPlace(tr.from, 'out', e.state.layout);
      const at = toWorld(source);
      const near = Math.min(
        ...idle.filter((c) => fleet.serves(c.v, tr, source, c.floorId)).map((c) => fleet.approach(c, at)),
      );
      return near - AGE_M * (e.state.t - tr.started) - (tr.urgent ? URGENT_M : 0);
    };
    let given: TransportRt[] = [];
    let compared = 0;
    let urgent = 0;
    fleet.send = (tr, idle) => {
      const mine = cost(tr, idle);
      for (const other of flow(e).transports) {
        if (other === tr || given.includes(other) || !other.trips.some((x) => x.state === 'WAITING'))
          continue;
        if (other.retry !== null && e.state.t < other.retry) continue;
        compared++;
        expect(mine, `${tr.id} before ${other.id}`).toBeLessThanOrEqual(cost(other, idle) + 1e-6);
      }
      if (tr.urgent) urgent++;
      given.push(tr);
      send(tr, idle);
    };
    for (let i = 0; i < 400; i++) {
      given = [];
      e.step();
      for (const tr of flow(e).transports)
        if (tr.trips.some((x) => x.state === 'WAITING'))
          expect(e.state.t - tr.started, tr.id).toBeLessThan(45);
    }
    expect(compared).toBeGreaterThan(50);
    expect(urgent).toBeGreaterThan(0);
  });

  it('is given to a vehicle of the right kind, and to one that is near', () => {
    const e = fresh();
    let given = 0;
    let far = 0;
    for (let i = 0; i < 200; i++) {
      const was = new Map(flow(e).vehicles.map((v) => [v.id, v.trip?.tr]));
      e.step();
      for (const v of flow(e).vehicles) {
        if (!v.trip || was.get(v.id) === v.trip.tr) continue;
        const tr = flow(e).transports.find((t) => t.id === v.trip!.tr)!;
        const at = toWorld(stopPlace(tr.from, 'out', e.state.layout));
        given++;
        if (Math.hypot(v.pos[0] - at[0], v.pos[2] - at[2]) > 80) far++;
      }
    }
    expect(given).toBeGreaterThan(50);
    expect(far / given).toBeLessThan(0.15);
  });

  it('is known ahead: a vehicle gets its next load before it has put down the last one', () => {
    const e = fresh();
    let ahead = 0;
    for (let i = 0; i < 200; i++) {
      e.step();
      ahead += flow(e).vehicles.filter((v) => v.next).length;
    }
    expect(ahead).toBeGreaterThan(20);
  });
});

describe('time', () => {
  const picture = (e: SimulationEngine) =>
    JSON.stringify(
      flow(e).vehicles.map((v: VehicleRt) => [v.id, v.pos, v.heading, v.status, v.steps, v.trip, v.next]),
    );

  it('stands still for the fleet when nothing is stepped, and while transport is interrupted', () => {
    const e = fresh();
    e.applyScenario('transport-interruption', 'x', { ratePct: 0, durationMin: 10 });
    e.step();
    const [clock, at] = [flow(e).clock, JSON.stringify(flow(e).vehicles.map((v) => [v.pos, v.steps]))];
    e.runFor(5);
    expect(flow(e).clock).toBe(clock);
    expect(JSON.stringify(flow(e).vehicles.map((v) => [v.pos, v.steps]))).toBe(at);
    e.runFor(20);
    expect(flow(e).clock).toBeGreaterThan(clock + 10);
  });

  it('passes the same way at any speed', () => {
    const [a, b] = [fresh(), fresh()];
    for (let i = 0; i < 100; i++) a.step();
    for (let i = 0; i < 20; i++) for (let k = 0; k < 5; k++) b.step();
    expect(picture(b)).toBe(picture(a));
    expect(flow(a).clock - flow(warm).clock).toBeCloseTo(100 * TICK_MIN, 1);
  });

  it('goes on the same way after a restart', () => {
    const a = fresh();
    a.runFor(6);
    const b = SimulationEngine.fromState(JSON.parse(JSON.stringify(a.state)) as EngineState);
    a.runFor(20);
    b.runFor(20);
    expect(picture(b)).toBe(picture(a));
  });
});

describe('the overview', () => {
  it('adds up', () => {
    const e = fresh();
    for (let i = 0; i < 100; i++) {
      e.step();
      const { logistics: l, vehicles, lifts } = flowLive(e);
      expect(l.active + l.waiting + l.blocked + l.idle).toBe(l.vehicles);
      expect(l.vehicles).toBe(vehicles.length);
      expect(l.floors.reduce((n, f) => n + f.moving + f.waiting, 0)).toBe(l.vehicles - l.idle);
      for (const f of l.floors) expect(f.congestion >= 0 && f.congestion <= 1).toBe(true);
      for (const x of lifts) expect(x.use >= 0 && x.use <= 1).toBe(true);
    }
  });
});
