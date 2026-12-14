import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { flowLive } from '../src/engine/flow-view';
import { SHOW_LEVELS } from '../src/engine/show';
import {
  bufferById,
  cargoAt,
  DOCKS,
  dockSpot,
  DOCK_SPOTS,
  handlingAt,
  isDock,
  MACHINES,
  palletLimit,
  palletPath,
  truckPose,
  TRUCK_ARRIVE_MIN,
  TRUCK_LEAVE_MIN,
  trucksClash,
  type TruckLive,
  vehicleAt,
  WAREHOUSES,
} from '../src/index';

/** Fictional targets of the visual simulation, as shares of all places. */
const BAND: Record<string, [number, number]> = { WH1: [0.5, 0.7], WH2: [0.55, 0.75], WH3: [0.6, 0.8] };
const STEPS_PER_HOUR = 240;
const live = (e: SimulationEngine) => e.live({ running: true, speed: 1 }, 0);

/** Where a truck is some minutes later. */
const poseIn = (k: TruckLive, later: number) => {
  const min = k.phase === 'ARRIVING' ? TRUCK_ARRIVE_MIN : k.phase === 'LEAVING' ? TRUCK_LEAVE_MIN : Infinity;
  return truckPose(k.dock, k.bay, k.phase, k.progress + later / min);
};

/** A truck that came and went in this run. */
interface Visit {
  phases: string[];
  pallets: number;
}

describe('the visual simulation over a day and a half', () => {
  const HOURS = 36;
  const share: Record<string, number[]> = { WH1: [], WH2: [], WH3: [] };
  const moves: Record<string, { in: number; out: number }> = {};
  const visits = new Map<string, Visit>();
  const without = new Map<string, number>();
  const jobs = new Map<string, Set<string>>();
  const problems: string[] = [];
  const statuses = new Set<string>();
  let e: SimulationEngine;
  let drawnJump = 0;
  let early = 0;

  beforeAll(() => {
    e = SimulationEngine.create(undefined, true);
    const start = Object.fromEntries(
      WAREHOUSES.flatMap((w) =>
        w.items.map((i) => [i.id, e.state.warehouses[w.id]!.slots.filter((x) => x?.item === i.id).length]),
      ),
    );
    let poses = new Map<string, { x: number; z: number; phase: string }>();
    for (let n = 0; n < HOURS * STEPS_PER_HOUR; n++) {
      e.step();
      for (const m of e.drainEvents().movements) {
        const k = (moves[m.itemId] ??= { in: 0, out: 0 });
        if (m.direction === 'INBOUND') k.in++;
        else k.out++;
      }
      if (n === 8 * STEPS_PER_HOUR) early = Object.keys(e.state.flow.batches).length;
      const at = `after ${((n + 1) / STEPS_PER_HOUR).toFixed(2)} h`;

      for (const w of WAREHOUSES) {
        const rt = e.state.warehouses[w.id]!;
        const taken = rt.slots.filter((x) => x !== null);
        share[w.id]!.push(taken.length / rt.slots.length);
        if (taken.length > palletLimit(w)) problems.push(`${w.id} is too full ${at}`);
        for (const i of w.items) {
          const lifted = rt.current?.direction === 'OUTBOUND' && rt.current.itemId === i.id ? 1 : 0;
          const k = moves[i.id] ?? { in: 0, out: 0 };
          const have = taken.filter((x) => x!.item === i.id).length + lifted;
          if (have !== start[i.id]! + k.in - k.out) problems.push(`${i.id} does not add up ${at}`);
        }
      }
      // A pallet is in one place only: in a rack, on a crane, on a truck or on its way.
      const stored = WAREHOUSES.flatMap((w) => {
        const rt = e.state.warehouses[w.id]!;
        return [...rt.slots.map((x) => x?.batch ?? ''), rt.current?.batch ?? ''].filter(Boolean);
      });
      const { trucks, spots } = e.state.show!;
      // An unloading truck still lists what it has put down, by its place in the bay. The last ones go first.
      const aboard = trucks.flatMap((k) =>
        k.dock === 'RECV' ? k.pallets.slice(0, k.pallets.length - k.moved) : k.pallets,
      );
      const moving = e.state.flow.transports.map((x) => x.batch);
      for (const list of [stored, aboard, moving, spots.DOCK.filter(Boolean), spots.RECV.filter(Boolean)])
        if (new Set(list).size !== list.length) problems.push(`A pallet is there twice ${at}`);
      const racks = new Set(stored);
      for (const id of [...aboard, ...moving])
        if (racks.has(id!)) problems.push(`${id} is also stored ${at}`);
      const carried = new Set(aboard);
      for (const id of moving) if (carried.has(id)) problems.push(`${id} is also on a truck ${at}`);

      for (const [b, level] of Object.entries(e.state.buffers))
        if (level < -1e-6 || level > bufferById.get(b)!.capacity + 1e-6)
          problems.push(`${b} holds ${level} ${at}`);

      for (const m of MACHINES) {
        statuses.add(e.machine(m.id).status);
        if (m.stageId === 'wh') continue;
        const job = e.flow.job(m.id);
        if (job) (jobs.get(m.id) ?? jobs.set(m.id, new Set()).get(m.id)!).add(job.id);
        else without.set(m.id, (without.get(m.id) ?? 0) + 1);
      }

      const now = new Map<string, { x: number; z: number; phase: string }>();
      for (const k of trucks) {
        const v = visits.get(k.id) ?? { phases: [], pallets: 0 };
        if (v.phases.at(-1) !== k.phase) v.phases.push(k.phase);
        v.pallets = Math.max(v.pallets, k.pallets.length);
        visits.set(k.id, v);
      }
      const list: TruckLive[] = e.flow.yard!.live();
      for (const k of list) {
        const p = truckPose(k.dock, k.bay, k.phase, k.progress);
        const was = poses.get(k.id);
        if (was) drawnJump = Math.max(drawnJump, Math.hypot(p.x - was.x, p.z - was.z));
        now.set(k.id, { ...p, phase: k.phase });
        // Also between two steps, where the picture shows them.
        for (const later of [0, 0.05, 0.1, 0.15, 0.2])
          for (const o of list)
            if (o.id > k.id && trucksClash(poseIn(k, later), poseIn(o, later)))
              problems.push(`${k.id} and ${o.id} touch ${at}`);
      }
      poses = now;
    }
  }, 240_000);

  it('never loses, doubles or invents a pallet, and no stock goes below nothing', () => {
    expect(problems.slice(0, 5)).toEqual([]);
  });

  it.each(WAREHOUSES.map((w) => w.id))('%s stays within its fictional band, and moves within it', (id) => {
    const list = share[id]!;
    const [low, high] = BAND[id]!;
    // The band is for what is usual. A truck that comes or goes may take it past the edge for a moment.
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    expect(mean).toBeGreaterThan(low);
    expect(mean).toBeLessThan(high);
    const outside = list.filter((x) => x < low || x > high).length / list.length;
    expect(outside).toBeLessThan(0.02);
    expect(Math.min(...list)).toBeGreaterThan(low - 0.03);
    expect(Math.max(...list)).toBeLessThan(high + 0.03);
    expect(Math.max(...list) - Math.min(...list)).toBeGreaterThan(0.05);
  });

  it('keeps every item in stock, and brings in and takes out all of them', () => {
    for (const w of WAREHOUSES)
      for (const i of w.items) {
        expect(moves[i.id]?.in, i.id).toBeGreaterThan(10);
        expect(moves[i.id]?.out, i.id).toBeGreaterThan(10);
        expect(SHOW_LEVELS[i.id], i.id).toBeDefined();
      }
  });

  it('keeps every machine at work, one job after the other', () => {
    for (const m of MACHINES) {
      if (m.stageId === 'wh') continue;
      expect((without.get(m.id) ?? 0) / (HOURS * STEPS_PER_HOUR), m.id).toBeLessThan(0.04);
      expect(jobs.get(m.id)!.size, m.id).toBeGreaterThan(5);
    }
    expect([...statuses].filter((s) => s !== 'RUNNING' && s !== 'IDLE')).toEqual([]);
  });

  it('trucks drive in, are handled and drive away, in that order and with a full load', () => {
    const gone = [...visits.entries()].filter(([id]) => !e.state.show!.trucks.some((k) => k.id === id));
    expect(gone.length).toBeGreaterThan(40);
    for (const [id, v] of gone) {
      expect(v.phases, id).toEqual(['ARRIVING', 'DOCKED', 'HANDLING', 'DOCKED', 'LEAVING']);
      expect(v.pallets, id).toBe(4);
    }
    // No jumps: a step of this run is four seconds on screen, in which a truck drives 16 m at most: 15 km/h.
    expect(drawnJump).toBeLessThan(17);
  });

  it('raises no alarms and keeps no history', () => {
    expect(Object.keys(e.state.alarms)).toEqual([]);
    expect(Object.keys(e.state.tasks)).toEqual([]);
    expect(Object.keys(e.state.flow.batches).length).toBeLessThan(early * 1.25);
  });
});

describe('the docks', () => {
  it('every place is a place of its own', () => {
    const all = (['DOCK', 'RECV'] as const).flatMap((d) =>
      Array.from({ length: DOCK_SPOTS }, (_, i) => dockSpot(i, d)),
    );
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(1.2);
    expect(Object.keys(DOCKS).every(isDock)).toBe(true);
  });

  it.each(['DOCK', 'RECV'] as const)(
    '%s: a pallet moves between its place and the truck in one go',
    (dock) => {
      for (const bay of [0, 1])
        for (let k = 0; k < 4; k++) {
          const [x, z] = dockSpot(bay * 4 + k, dock);
          const from = palletPath(dock, bay, k, 0);
          expect(from.x).toBeCloseTo(x, 6);
          expect(from.z).toBeCloseTo(z, 6);
          expect(from.y).toBe(0);
          let was = from;
          for (let t = 0.01; t <= 1.0001; t += 0.01) {
            const p = palletPath(dock, bay, k, t);
            expect(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)).toBeLessThan(0.2);
            // It only rises together with the lift it stands on.
            if (p.y > 0 && p.y < 1) expect(p.lift).toBeCloseTo(p.y, 6);
            was = p;
          }
          expect(was.lift).toBeCloseTo(0, 6);
        }
      expect(handlingAt(dock, 0).t).toBeCloseTo(dock === 'DOCK' ? 0 : 1, 6);
    },
  );
});

describe('from one message to the next', () => {
  it.each([true, false])('vehicles and doors go on from where they were (visual simulation: %s)', (show) => {
    const e = SimulationEngine.create(undefined, show);
    e.runFor(60);
    e.flow.fleet.clearTrails();
    let last = flowLive(e);
    let [far, doors] = [0, 0];
    for (let n = 0; n < 6 * STEPS_PER_HOUR; n++) {
      e.step();
      e.drainEvents();
      const now = flowLive(e);
      e.flow.fleet.clearTrails();
      now.vehicles.forEach((v, i) => {
        const was = last.vehicles[i]!.position;
        const [x, y, z] = v.motion.length > 0 ? vehicleAt(v, now.window.from) : v.position;
        far = Math.max(far, Math.hypot(x - was[0], y - was[1], z - was[2]));
      });
      now.doors.forEach((d, i) => {
        doors = Math.max(doors, Math.abs(cargoAt(d.motion, now.window.from, d.open) - last.doors[i]!.open));
      });
      last = now;
    }
    expect(far).toBeLessThan(0.03);
    expect(doors).toBeLessThan(0.02);
  });
});

describe('one clock, one outcome', () => {
  it('the same start leads to the same factory', () => {
    const run = () => {
      const e = SimulationEngine.create(undefined, true);
      e.runFor(240);
      return JSON.stringify(live(e));
    };
    expect(run()).toBe(run());
  });

  it('the live message leaves out what the visual simulation does not keep', () => {
    const e = SimulationEngine.create(undefined, true);
    e.runFor(60);
    const f = flowLive(e);
    expect(f.trucks).toBeDefined();
    expect([f.dependencies, f.bottlenecks, f.balance, f.events].every((x) => x.length === 0)).toBe(true);
  });
});
