import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/engine/engine';
import { CALM_TICK_MIN } from '../src/engine/state';
import {
  type Activity,
  activityAt,
  buildingById,
  crossingKerbs,
  crossingStripes,
  DEPARTMENTS,
  floorOrigin,
  furnitureAt,
  furnitureOn,
  newSpot,
  obstaclesOn,
  onCrossing,
  PEOPLE,
  PERSON_BODY,
  PERSON_R,
  personById,
  type PersonStep,
  personStepAt,
  spotAt,
  stepPose,
  storesOn,
  VEHICLES,
  vehicleAt,
  WALK_SPEED,
  walkRoute,
  WALKS,
  YARD,
} from '../src/index';

const gapTo = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) =>
  Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

describe('who works here', () => {
  it('a dozen or so made-up workers, one at least in every department, known by a number only', () => {
    expect(PEOPLE.length).toBeGreaterThanOrEqual(12);
    expect(PEOPLE.length).toBeLessThanOrEqual(16);
    expect(new Set(PEOPLE.map((p) => p.id)).size).toBe(PEOPLE.length);
    for (const p of PEOPLE) {
      expect(p.id).toMatch(/^W-\d\d$/);
      expect(Object.keys(p).sort()).toEqual(['departmentId', 'floorId', 'id', 'round']);
      expect(personById.get(p.id)).toBe(p);
    }
    const staffed = new Set(PEOPLE.map((p) => p.departmentId));
    expect(DEPARTMENTS.filter((d) => !staffed.has(d.id)).map((d) => d.id)).toEqual([]);
  });

  it('every round of tasks uses places that exist, and puts down the box it has picked up', () => {
    for (const p of PEOPLE) {
      let carries = false;
      for (const t of p.round) {
        expect(WALKS[p.floorId]!.spots[t.spot], `${p.id} ${t.spot}`).toBeDefined();
        if (t.do === 'PICK') {
          expect(carries).toBe(false);
          carries = true;
        } else if (t.do === 'PLACE') {
          expect(carries).toBe(true);
          carries = false;
          expect(furnitureAt(p.floorId, t.spot)).toBeDefined();
        } else if (t.do !== 'IDLE') expect(carries, `${p.id} ${t.do} with a box`).toBe(false);
      }
      expect(carries).toBe(false);
    }
  });
});

describe('where they walk', () => {
  const ways = PEOPLE.flatMap((p) =>
    p.round.flatMap((t, i) => {
      const to = p.round[(i + 1) % p.round.length]!;
      return to.spot === t.spot ? [] : [{ p, from: t.spot, to: to.spot }];
    }),
  );

  it('from place to place without touching a machine, a rack or a wall', () => {
    const near: string[] = [];
    for (const { p, from, to } of ways) {
      const path = walkRoute(p.floorId, from, to);
      const [ox, oy, oz] = floorOrigin(p.floorId);
      const solid = [...(p.floorId === YARD ? [] : obstaclesOn(p.floorId)), ...storesOn(p.floorId)];
      const b = p.floorId === YARD ? null : buildingById.get(p.floorId.slice(0, 2) as 'F1')!;
      // It leads from one place to the other.
      const [a, z] = [spotAt(p.floorId, from).at, spotAt(p.floorId, to).at];
      expect(Math.hypot(path[0]![0] - a[0], path[0]![2] - a[2])).toBeLessThan(0.01);
      expect(Math.hypot(path.at(-1)![0] - z[0], path.at(-1)![2] - z[2])).toBeLessThan(0.01);
      for (let i = 1; i < path.length; i++) {
        const [q, r] = [path[i - 1]!, path[i]!];
        const len = Math.hypot(r[0] - q[0], r[2] - q[2]);
        expect(r[1]).toBeCloseTo(oy, 6);
        for (let s = 0; s <= len; s += 0.1) {
          const x = q[0] + ((r[0] - q[0]) * s) / len - ox;
          const zz = q[2] + ((r[2] - q[2]) * s) / len - oz;
          for (const o of solid)
            if (gapTo(o.rect, x, zz) < PERSON_R - 0.05) near.push(`${p.id} ${from}>${to} ${o.name}`);
          if (b && (Math.abs(x) > b.width / 2 - 0.5 || Math.abs(zz) > b.depth / 2 - 0.5))
            near.push(`${p.id} ${from}>${to} wall`);
        }
      }
    }
    expect([...new Set(near)]).toEqual([]);
  });

  it('crossings have kerbs on both sides, and stripes that do not overlap', () => {
    for (const [floorId, w] of Object.entries(WALKS)) {
      const kerbs = crossingKerbs(floorId);
      w.crossings.forEach((r, i) => {
        expect(kerbs.filter((k) => k.crossing === i).length, `${floorId} ${i}`).toBeGreaterThanOrEqual(2);
        expect(onCrossing(floorId, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)).toBe(true);
      });
      const stripes = crossingStripes(floorId);
      stripes.forEach((a, i) =>
        stripes.slice(i + 1).forEach((b) => {
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1).toBe(false);
        }),
      );
      if (w.crossings.length > 0) expect(stripes.length).toBeGreaterThan(0);
    }
  });
});

/** Runs the simulation and looks at everybody, and every vehicle, at each step. */
function watch(hours: number, calm: boolean) {
  const e = SimulationEngine.create(undefined, true);
  e.runFor(90);
  e.drainEvents();
  if (calm) e.tickMin = CALM_TICK_MIN;
  e.flow.fleet.clearTrails();
  const out = {
    problems: new Set<string>(),
    nearest: Infinity,
    activities: new Map<string, Set<Activity>>(PEOPLE.map((p) => [p.id, new Set()])),
    waited: 0,
    moving: 0,
    tasks: [] as number[],
    crew: e.state.show!.crew,
    stores: [] as { id: string; share: number }[],
  };
  const solid = new Map(
    PEOPLE.map((p) => [
      p.floorId,
      [
        ...(p.floorId === YARD ? [] : obstaclesOn(p.floorId)),
        ...storesOn(p.floorId),
        ...furnitureOn(p.floorId).filter((f) => f.name !== 'Bench'),
      ],
    ]),
  );
  const last = new Map<string, { x: number; z: number; h: number; t: number; step: PersonStep }>();
  const spot = newSpot();
  const steps = (hours * 60) / e.tickMin;
  for (let k = 0; k < steps; k++) {
    e.step();
    e.drainEvents();
    const f = e.live({ running: true, speed: 1 }, 0).flow;
    e.flow.fleet.clearTrails();
    const { from, to } = f.window;
    out.moving += f.vehicles.filter((v) => v.status === 'MOVING').length / steps;
    for (const t of [(from + to) / 2, to]) {
      const here = f.people!.map((p) => {
        const step = personStepAt(p.steps, t)!;
        const at = stepPose(step, t, PERSON_BODY, spot);
        const { activity, note } = activityAt(step, t);
        out.activities.get(p.id)!.add(activity);
        if (note) out.waited++;
        return { id: p.id, floorId: p.floorId, step, x: at.x, y: at.y, z: at.z, h: at.heading };
      });
      for (const p of here) {
        const was = last.get(p.id);
        if (was) {
          const far = Math.hypot(p.x - was.x, p.z - was.z);
          if (far > (t - was.t) * WALK_SPEED * 1.05 + 0.02)
            out.problems.add(`${p.id} jumped ${far.toFixed(2)} m`);
        }
        last.set(p.id, { x: p.x, z: p.z, h: p.h, t, step: p.step });
        const [ox, oy, oz] = floorOrigin(p.floorId);
        if (p.floorId !== YARD && Math.abs(p.y - oy) > 1e-6) out.problems.add(`${p.id} off the floor`);
        for (const o of solid.get(p.floorId)!)
          if (gapTo(o.rect, p.x - ox, p.z - oz) < PERSON_R - 0.1) out.problems.add(`${p.id} in ${o.name}`);
        for (const q of here)
          if (q.id > p.id && Math.abs(q.y - p.y) < 2 && Math.hypot(q.x - p.x, q.z - p.z) < 0.5)
            out.problems.add(`${p.id} meets ${q.id}`);
      }
      for (const v of f.vehicles) {
        const [x, y, z, h] = vehicleAt(v, t);
        const [L, W] = VEHICLES[v.type].size;
        for (const p of here) {
          const [dx, dz] = [p.x - x, p.z - z];
          if (Math.abs(p.y - y) > 2 || dx * dx + dz * dz > 16) continue;
          const along = Math.abs(dx * Math.cos(h) + dz * Math.sin(h)) - L / 2;
          const beside = Math.abs(-dx * Math.sin(h) + dz * Math.cos(h)) - W / 2;
          const gap = Math.hypot(Math.max(along, 0), Math.max(beside, 0));
          out.nearest = Math.min(out.nearest, gap);
          if (gap < PERSON_R - 0.05) out.problems.add(`${p.id} touches ${v.id}`);
        }
      }
    }
  }
  out.tasks = e.state.show!.crew.people.map((p) => p.tasks);
  const live = e.live({ running: true, speed: 1 }, 0);
  out.stores = live.warehouses.map((w) => ({ id: w.id, share: w.occupied / w.total }));
  return out;
}

describe('two hours and a half on the floor, at the pace they are watched', () => {
  let run: ReturnType<typeof watch>;
  beforeAll(() => {
    run = watch(2.5, true);
  }, 120_000);

  it('nobody touches a vehicle, a machine or one another, and nobody jumps', () => {
    expect([...run.problems]).toEqual([]);
    expect(run.nearest).toBeGreaterThan(PERSON_R - 0.05);
  });

  it('everybody does what their department needs, and all kinds of work are seen', () => {
    const all = new Set([...run.activities.values()].flatMap((s) => [...s]));
    expect([...all].sort()).toEqual(
      ['IDLE', 'MACHINE_INSPECTION', 'MATERIAL_HANDLING', 'PACKING_ASSISTANCE', 'REST', 'WALKING'].sort(),
    );
    expect(run.activities.get(PEOPLE.find((p) => p.departmentId === 'PCK')!.id)).toContain(
      'PACKING_ASSISTANCE',
    );
    for (const [id, set] of run.activities) expect(set.size, id).toBeGreaterThanOrEqual(3);
  });

  it('people cross, wait their turn, and vehicles still get through', () => {
    expect(run.crew.crossed).toBeGreaterThan(200);
    expect(run.waited).toBeGreaterThan(0);
    expect(run.moving).toBeGreaterThan(15);
  });

  it('stores stay in their range', () => {
    const band: Record<string, [number, number]> = { WH1: [0.5, 0.7], WH2: [0.55, 0.75], WH3: [0.6, 0.8] };
    for (const { id, share } of run.stores) {
      expect(share, id).toBeGreaterThanOrEqual(band[id]![0]);
      expect(share, id).toBeLessThanOrEqual(band[id]![1]);
    }
  });
});

describe('two shifts', () => {
  let run: ReturnType<typeof watch>;
  beforeAll(() => {
    run = watch(16, false);
  }, 120_000);

  it('nobody is ever stuck, and vehicles give way to people who wait', () => {
    expect([...run.problems]).toEqual([]);
    // Every round takes minutes: all have gone on working to the end.
    for (const [i, n] of run.tasks.entries()) expect(n, PEOPLE[i]!.id).toBeGreaterThan(200);
    expect(run.crew.yielded).toBeGreaterThan(0);
    expect(run.crew.longest).toBeLessThan(4);
  });
});

describe('the steps of a person', () => {
  const e = SimulationEngine.create(undefined, true);
  e.runFor(30);
  e.tickMin = CALM_TICK_MIN;
  const all = new Map<string, Map<number, PersonStep>>(PEOPLE.map((p) => [p.id, new Map()]));
  for (let k = 0; k < 20 / CALM_TICK_MIN; k++) {
    e.step();
    e.drainEvents();
    for (const p of e.live({ running: true, speed: 1 }, 0).flow.people!)
      for (const s of p.steps) all.get(p.id)!.set(s.t0, s);
  }

  it('each begins where and when the one before ended, facing the same way', () => {
    const [a, b] = [newSpot(), newSpot()];
    for (const [id, map] of all) {
      const steps = [...map.values()].sort((x, y) => x.t0 - y.t0);
      expect(steps.length, id).toBeGreaterThan(5);
      for (let i = 1; i < steps.length; i++) {
        const [p, q] = [steps[i - 1]!, steps[i]!];
        expect(q.t0).toBeCloseTo(p.t1, 6);
        stepPose(p, p.t1, PERSON_BODY, a);
        stepPose(q, q.t0, PERSON_BODY, b);
        expect(Math.hypot(a.x - b.x, a.z - b.z), id).toBeLessThan(0.02);
        const turn = Math.abs(Math.atan2(Math.sin(a.heading - b.heading), Math.cos(a.heading - b.heading)));
        expect(turn, `${id} ${p.kind}>${q.kind}`).toBeLessThan(0.06);
      }
    }
  });

  it('nothing moves while the simulation stands still', () => {
    const look = () => JSON.stringify(e.live({ running: false, speed: 1 }, 0).flow.people);
    expect(look()).toBe(look());
  });

  it('without the visual simulation there is nobody', () => {
    const plain = SimulationEngine.create();
    plain.step();
    expect(plain.live({ running: true, speed: 1 }, 0).flow.people).toBeUndefined();
  });
});
