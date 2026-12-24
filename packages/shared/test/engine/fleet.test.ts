import {
  capacityOf,
  checkPoint,
  fleetById,
  FLEET,
  floorHeightOf,
  LIFT_HALF,
  liftOf,
  BUILDINGS,
  obstacleAt,
  placeAt,
  stopPlace,
  stopSpot,
  toWorld,
  VEHICLES,
  sampleTimes,
  vehicleAt,
} from '@twin/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '@twin/shared/engine/engine';
import { SUBSTEPS } from '@twin/shared/engine/fleet-parts';
import { flowLive } from '@twin/shared/engine/flow-view';
import { type EngineState, TICK_MIN, type VehicleRt } from '@twin/shared/engine/state';

let warm: SimulationEngine;
beforeAll(() => {
  warm = SimulationEngine.create(7);
  warm.runFor(90);
  warm.drainEvents();
});
const fresh = () => warm.clone();
const flow = (e: SimulationEngine) => e.state.flow;
const specOf = (v: VehicleRt) => VEHICLES[fleetById.get(v.id)!.type];
function until(e: SimulationEngine, done: () => boolean): void {
  for (let i = 0; !done(); i++) {
    if (i > 2880) throw new Error('It did not happen within half a simulated day');
    e.step();
  }
}

/**
 * Where the web app draws each vehicle at the times of the samples of a message: x, y, z, heading, containers on
 * board. None for a vehicle that stood still all the time.
 */
function samples(e: SimulationEngine): Map<string, number[][]> {
  const live = flowLive(e);
  e.flow.fleet.clearTrails();
  const times = sampleTimes(live);
  return new Map(
    live.vehicles.map((v) => [v.id, v.motion.length > 0 ? times.map((t) => vehicleAt(v, t)) : []]),
  );
}
const inLift = (v: VehicleRt, clock: number) =>
  v.steps.some((x) => x.kind === 'lift' && x.t0 <= clock + 0.01 && x.t1 >= clock - TICK_MIN - 0.01);

describe('movement', () => {
  it('keeps every vehicle on the ground, never teleports and never exceeds its speed', () => {
    const e = fresh();
    samples(e);
    const last = new Map<string, number[]>();
    for (let i = 0; i < 800; i++) {
      e.step();
      for (const v of flow(e).vehicles) expect(checkPoint(v.pos), `${v.id} at ${v.pos.join()}`).toBeNull();
      const got = samples(e);
      for (const v of flow(e).vehicles)
        for (const p of got.get(v.id)!) {
          const q = last.get(v.id);
          last.set(v.id, p);
          if (!q) continue;
          const step = Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
          const top = inLift(v, flow(e).clock) ? 62 : specOf(v).speed * 1.1;
          expect(step, v.id).toBeLessThanOrEqual((top * TICK_MIN) / SUBSTEPS + 0.03);
        }
    }
  });

  it('accelerates and brakes', () => {
    const e = fresh();
    samples(e);
    for (let i = 0; i < 300; i++) {
      e.step();
      const got = samples(e);
      for (const v of flow(e).vehicles) {
        // Neither on a lift nor just given a new timetable.
        if (inLift(v, flow(e).clock) || (v.steps[0]?.t0 ?? 0) > flow(e).clock - 2 * TICK_MIN) continue;
        const list = got.get(v.id)!;
        const d = list.slice(1).map((p, k) => Math.hypot(p[0]! - list[k]![0]!, p[2]! - list[k]![2]!));
        const top = (specOf(v).speed * TICK_MIN) / SUBSTEPS;
        for (let k = 1; k < d.length; k++) expect(Math.abs(d[k]! - d[k - 1]!), v.id).toBeLessThan(top * 0.9);
      }
    }
  });

  it('faces the way it drives', () => {
    const e = fresh();
    samples(e);
    let seen = 0;
    for (let i = 0; i < 300; i++) {
      e.step();
      const got = samples(e);
      for (const v of flow(e).vehicles) {
        if (inLift(v, flow(e).clock)) continue;
        const list = got.get(v.id)!;
        for (let k = 1; k < list.length; k++) {
          const [dx, dz] = [list[k]![0]! - list[k - 1]![0]!, list[k]![2]! - list[k - 1]![2]!];
          const len = Math.hypot(dx, dz);
          if (len < 0.3) continue;
          seen++;
          const mid =
            list[k - 1]![3]! +
            Math.atan2(Math.sin(list[k]![3]! - list[k - 1]![3]!), Math.cos(list[k]![3]! - list[k - 1]![3]!)) /
              2;
          expect((dx * Math.cos(mid) + dz * Math.sin(mid)) / len, v.id).toBeGreaterThan(0.7);
        }
      }
    }
    expect(seen).toBeGreaterThan(500);
  });

  it('rides the lift on its platform, one vehicle at a time', () => {
    const e = fresh();
    let rides = 0;
    for (let i = 0; i < 1200; i++) {
      e.step();
      for (const lift of flow(e).lifts) {
        const def = liftOf(lift.buildingId)!;
        const [bx, bz] = BUILDINGS.find((b) => b.id === lift.buildingId)!.position;
        const on = flow(e).vehicles.filter(
          (v) =>
            Math.abs(v.pos[0] - bx - def.x) < LIFT_HALF - 0.4 &&
            Math.abs(v.pos[2] - bz - def.z) < LIFT_HALF - 0.4,
        );
        expect(on.length).toBeLessThanOrEqual(1);
        if (on.length === 0) continue;
        expect(on[0]!.id).toBe(lift.vehicle);
        expect(on[0]!.pos[1]).toBeCloseTo(lift.y);
        rides++;
      }
    }
    expect(rides).toBeGreaterThan(10);
  });

  it('stands still while the simulation is not stepped', () => {
    const e = fresh();
    const a = JSON.stringify(flowLive(e).vehicles);
    expect(JSON.stringify(flowLive(e).vehicles)).toBe(a);
  });

  it('gets to the same state however many steps are run at once', () => {
    const a = fresh();
    const b = fresh();
    for (let i = 0; i < 200; i++) a.step();
    b.runFor(200 * TICK_MIN);
    expect(JSON.stringify(a.state.flow.vehicles)).toBe(JSON.stringify(b.state.flow.vehicles));
  });
});

describe('cargo', () => {
  it('never carries more than fits, and the trips of a batch add up', () => {
    const e = fresh();
    let split = 0;
    for (let i = 0; i < 600; i++) {
      e.step();
      for (const v of flowLive(e).vehicles) expect(v.containers).toBeLessThanOrEqual(capacityOf(v.type));
      for (const t of flowLive(e).transports) {
        expect(t.containers).toBeGreaterThan(0);
        expect(t.waiting + t.delivered).toBeLessThanOrEqual(t.containers);
      }
      split += flow(e).transports.filter((t) => t.trips.length > 1).length;
    }
    expect(split).toBeGreaterThan(0);
  });

  it('is loaded at the source, stays on board and is unloaded at the destination', () => {
    const e = fresh();
    until(e, () => flow(e).transports.some((t) => t.mode === 'CART' && t.trips[0]!.state === 'WAITING'));
    const tr = flow(e).transports.find((t) => t.mode === 'CART' && t.trips[0]!.state === 'WAITING')!;
    const trip = tr.trips[0]!;
    const seen: string[] = [];
    const at = (side: 'from' | 'to') =>
      toWorld(stopPlace(tr[side], side === 'from' ? 'out' : 'in', e.state.layout));
    until(e, () => {
      const live = flowLive(e).vehicles.find((x) => x.id === trip.vehicle);
      if (trip.vehicle && live?.transportId === tr.id) {
        if (seen.at(-1) !== live.status) seen.push(live.status);
        // Quicker than an engine step: it may already be over.
        const work = e.state.flow.vehicles
          .find((x) => x.id === trip.vehicle)!
          .steps.find((x) => x.kind === 'work' && x.tr === tr.id && x.done);
        if (work?.kind === 'work' && !seen.includes(`${work.what}ING`)) seen.push(`${work.what}ING`);
        const near = (p: readonly number[]) => Math.hypot(...live.position.map((v, i) => v - p[i]!)) < 0.02;
        if (live.status === 'LOADING') expect(near(at('from'))).toBe(true);
        if (live.status === 'UNLOADING') expect(near(at('to'))).toBe(true);
        if (trip.state === 'ASSIGNED' && live.status !== 'LOADING') expect(live.aboard).toBe(0);
        if (trip.state === 'LOADED' && live.status !== 'UNLOADING') expect(live.aboard).toBe(trip.n);
      }
      return !flow(e).transports.includes(tr);
    });
    expect(seen).toContain('LOADING');
    expect(trip.state).toBe('DONE');
    if (seen.includes('UNLOADING')) expect(seen.indexOf('LOADING')).toBeLessThan(seen.indexOf('UNLOADING'));
    // Empty again, and free for the next load.
    expect(flowLive(e).vehicles.find((x) => x.id === trip.vehicle)!.aboard).toBe(0);
  });

  it('is delivered as one batch when every trip has arrived', () => {
    const e = fresh();
    until(e, () => flow(e).transports.some((t) => t.trips.length > 1));
    const tr = flow(e).transports.find((t) => t.trips.length > 1)!;
    const qty = flow(e).batches[tr.batch]!.qty;
    until(e, () => {
      if (tr.trips.some((x) => x.state !== 'DONE')) expect(flow(e).transports).toContain(tr);
      return !flow(e).transports.includes(tr);
    });
    const done = [...e.drainEvents().flow].filter(
      (x) => x.type === 'TRANSPORT_COMPLETED' && x.batchId === tr.batch,
    );
    expect(done).toHaveLength(1);
    expect(done[0]!.quantity).toBe(qty);
  });

  it('is carried by the right vehicle, and carts stay in their building', () => {
    const e = fresh();
    for (let i = 0; i < 600; i++) {
      e.step();
      for (const v of flow(e).vehicles) {
        const def = fleetById.get(v.id)!;
        const tr = v.trip && flow(e).transports.find((t) => t.id === v.trip!.tr);
        if (tr)
          expect(def.type).toBe(tr.mode === 'YARD' ? 'TUGGER' : tr.mode === 'DOCK' ? 'FORKLIFT' : 'CART');
        if (def.type === 'CART') expect(placeAt(v.pos).floorId.slice(0, 2)).toBe(def.buildingId);
      }
    }
  });
});

describe('what cannot be done', () => {
  /** In front of a loom, where vehicles stop to collect. */
  const inTheWay = (e: SimulationEngine) => {
    const [x, z] = stopSpot('WVG-01', 'out');
    e.setLayout([{ machineId: 'WVG-04', x, z: z + 1, rotation: 0 }]);
  };

  it('blocks a transport with no way, says why, and goes on when there is one', () => {
    const e = fresh();
    inTheWay(e);
    const blocked = () => flow(e).transports.find((t) => t.from === 'WVG-01' && t.note);
    until(e, () => blocked() !== undefined);
    const tr = blocked()!;
    expect(tr.note).toMatch(/Weaving Machine 04 stands where a vehicle has to stop/);
    expect(flow(e).batches[tr.batch]!.status).toBe('BLOCKED');
    expect(flowLive(e).transports.find((t) => t.id === tr.id)!.note).toBe(tr.note);
    e.runFor(10);
    expect(flow(e).transports).toContain(tr);
    const events = e
      .drainEvents()
      .flow.filter((x) => x.type === 'TRANSPORT_BLOCKED' && x.batchId === tr.batch);
    expect(events).toHaveLength(1);
    e.setLayout([]);
    until(e, () => !flow(e).transports.includes(tr));
  });

  it('sends a vehicle back whose way is cut off, without moving it elsewhere', () => {
    const e = fresh();
    const bound = () =>
      flow(e).vehicles.find(
        (v) =>
          v.speed > 0 &&
          v.trip &&
          flow(e).transports.find((t) => t.id === v.trip!.tr)!.from === 'WVG-01' &&
          v.steps.find((x) => x.t1 > flow(e).clock)!.goal === 'SOURCE',
      );
    until(e, () => bound() !== undefined);
    const v = bound()!;
    const tr = flow(e).transports.find((t) => t.id === v.trip!.tr)!;
    inTheWay(e);
    for (let i = 0; i < 8; i++) {
      const at = [...v.pos];
      e.step();
      expect(Math.hypot(...v.pos.map((x, k) => x - at[k]!))).toBeLessThan(specOf(v).speed * TICK_MIN * 1.1);
    }
    expect(tr.trips.every((x) => x.vehicle !== v.id || x.state !== 'ASSIGNED')).toBe(true);
    expect(tr.note).toMatch(/stands where a vehicle has to stop/);
    e.setLayout([]);
    until(e, () => !flow(e).transports.includes(tr));
  });

  it('drives around machines that were moved', () => {
    const e = fresh();
    e.runFor(5);
    e.setLayout([{ machineId: 'WVG-05', x: -2, z: -1, rotation: 0 }]);
    for (let i = 0; i < 600; i++) {
      e.step();
      for (const v of flow(e).vehicles) {
        const p = placeAt(v.pos);
        if (p.floorId === 'F2-2') expect(checkPoint(v.pos, e.state.layout), v.id).toBeNull();
      }
    }
    expect(obstacleAt('F2-2', [-2, -1], e.state.layout)).toBe('Weaving Machine 05');
  });

  it('stops everything during an interruption', () => {
    const e = fresh();
    e.applyScenario('transport-interruption', 'x', { ratePct: 0, durationMin: 20 });
    e.step();
    const at = JSON.stringify(flow(e).vehicles.map((v) => v.pos));
    const lifts = JSON.stringify(flow(e).lifts.map((l) => l.y));
    e.runFor(15);
    expect(JSON.stringify(flow(e).vehicles.map((v) => v.pos))).toBe(at);
    expect(JSON.stringify(flow(e).lifts.map((l) => l.y))).toBe(lifts);
    for (const v of flow(e).vehicles) expect(['IDLE', 'BLOCKED']).toContain(v.status);
  });

  it('keeps moving goods while machines are broken, and takes nothing from a broken one', () => {
    const e = fresh();
    e.failMachine('WVG-01');
    e.runFor(10);
    const count = () => flow(e).transports.filter((t) => t.from === 'WVG-01').length;
    const before = count();
    e.runFor(20);
    expect(count()).toBeLessThanOrEqual(before);
  });
});

describe('old snapshots', () => {
  it('get a fleet, and what was under way waits for a vehicle', () => {
    const e = fresh();
    until(e, () => flow(e).transports.length > 5);
    const state = structuredClone(e.state);
    const raw = state.flow as unknown as Record<string, unknown>;
    delete raw['vehicles'];
    delete raw['lifts'];
    for (const t of state.flow.transports as unknown as Record<string, unknown>[]) {
      delete t['trips'];
      delete t['note'];
      delete t['retry'];
      t['mode'] = t['mode'] === 'YARD' ? 'BRIDGE' : t['mode'];
    }
    const old = SimulationEngine.fromState(JSON.parse(JSON.stringify(state)) as EngineState);
    expect(flow(old).vehicles).toHaveLength(FLEET.length);
    expect(flow(old).batches).toEqual(JSON.parse(JSON.stringify(state.flow.batches)));
    const ids = flow(old).transports.map((t) => t.id);
    expect(flow(old).transports.every((t) => t.trips.length > 0 && t.mode !== ('BRIDGE' as string))).toBe(
      true,
    );
    until(old, () => ids.every((id) => !flow(old).transports.some((t) => t.id === id)));
  });

  it('from before there were timetables send vehicles off from their bays, with what they had on board', () => {
    const e = fresh();
    until(e, () => flow(e).transports.some((t) => t.trips.some((x) => x.state === 'LOADED')));
    const state = JSON.parse(JSON.stringify(e.state)) as EngineState;
    const raw = state.flow as unknown as Record<string, unknown> & { vehicles: Record<string, unknown>[] };
    delete raw['clock'];
    for (const v of raw.vehicles) {
      delete v['steps'];
      delete v['next'];
      Object.assign(v, { legs: [], odo: 1, goal: null, work: null });
    }
    // In that version, a vehicle had one trip at a time.
    const carried = new Set(state.flow.vehicles.flatMap((v) => (v.trip ? [`${v.trip.tr}:${v.trip.n}`] : [])));
    for (const t of state.flow.transports)
      t.trips.forEach((x, n) => {
        if (x.state === 'ASSIGNED' && !carried.has(`${t.id}:${n}`))
          Object.assign(x, { state: 'WAITING', vehicle: null });
      });
    const ids = state.flow.transports.map((t) => t.id);
    const old = SimulationEngine.fromState(state);
    for (const v of flow(old).vehicles)
      expect(Math.abs(v.pos[0] - toWorld(fleetById.get(v.id)!)[0])).toBeLessThan(0.01);
    until(old, () => ids.every((id) => !flow(old).transports.some((t) => t.id === id)));
  });

  it('restore vehicles where they were', () => {
    const a = fresh();
    a.runFor(7);
    const b = SimulationEngine.fromState(JSON.parse(JSON.stringify(a.state)) as EngineState);
    a.runFor(20);
    b.runFor(20);
    expect(JSON.stringify(b.state.flow.vehicles.map((v) => v.pos))).toBe(
      JSON.stringify(a.state.flow.vehicles.map((v) => v.pos)),
    );
    expect(floorHeightOf('F1-1')).toBe(0.25);
  });
});
