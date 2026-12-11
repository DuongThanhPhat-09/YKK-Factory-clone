import { describe, expect, it } from 'vitest';
import {
  bufferUsers,
  BUILDINGS,
  capacityOf,
  cargoSpot,
  checkPath,
  checkPoint,
  CONTAINER,
  containersFor,
  DECK_Y,
  doorById,
  DOORS,
  driveDistance,
  driveMinutes,
  FLEET,
  floorHeightOf,
  groundY,
  LANE_Z,
  MACHINES,
  OUTWARD,
  pathLength,
  PER_CONTAINER,
  planRoute,
  pointAlong,
  RAMP_LENGTH,
  RouteError,
  splitAtReversals,
  splitLoad,
  STAGES,
  stopPlace,
  stopSpot,
  toWorld,
  transportMode,
  transportPath,
  transportRoute,
  VEHICLE_TYPE_IDS,
  VEHICLES,
  WAREHOUSES,
} from '../src';

/** Every pair of places between which material moves. */
const pairs = [
  ...new Map(
    [
      ...STAGES.flatMap((s) =>
        MACHINES.filter((m) => m.stageId === s.id).flatMap((m) =>
          s.recipes.flatMap((r) => bufferUsers.get(r.output)!.map((to) => [m.id, to] as const)),
        ),
      ),
      ...WAREHOUSES.flatMap((w) =>
        w.items.flatMap((i) =>
          i.sink.kind === 'buffer'
            ? bufferUsers.get(i.sink.buffer)!.map((to) => [w.machineId, to] as const)
            : [[w.machineId, 'DOCK'] as const],
        ),
      ),
    ].map((p) => [p.join('>'), p]),
  ).values(),
];

describe('vehicles and cargo', () => {
  it('keeps every container on the deck, stacked without overlap or gaps', () => {
    for (const type of VEHICLE_TYPE_IDS) {
      const { deck, size, slots } = VEHICLES[type];
      const spots = Array.from({ length: capacityOf(type) }, (_, i) => cargoSpot(type, i));
      spots.forEach(([x, y, z], i) => {
        expect(Math.abs(x - deck.x) + CONTAINER.length / 2).toBeLessThanOrEqual(deck.length / 2 + 1e-9);
        expect(Math.abs(z) + CONTAINER.width / 2).toBeLessThanOrEqual(deck.width / 2 + 1e-9);
        expect(Math.abs(x) + CONTAINER.length / 2).toBeLessThanOrEqual(size[0] / 2 + 0.2);
        // It stands on the deck, or on a container that is already there.
        const below = spots
          .slice(0, i)
          .find((s) => s[0] === x && s[2] === z && Math.abs(s[1] + CONTAINER.height - y) < 1e-9);
        expect(y === DECK_Y || below !== undefined).toBe(true);
        for (const [x2, y2, z2] of spots.slice(0, i))
          expect(
            Math.abs(x - x2) >= CONTAINER.length ||
              Math.abs(z - z2) >= CONTAINER.width ||
              Math.abs(y - y2) >= CONTAINER.height - 1e-9,
          ).toBe(true);
      });
      expect(new Set(spots.map(String)).size).toBe(slots[0] * slots[1] * slots[2]);
    }
  });

  it('turns quantities into whole containers', () => {
    expect(containersFor('YARN', 0)).toBe(0);
    expect(containersFor('YARN', 0.1)).toBe(1);
    expect(containersFor('YARN', PER_CONTAINER.YARN)).toBe(1);
    expect(containersFor('YARN', PER_CONTAINER.YARN + 0.01)).toBe(2);
  });

  it('splits a load that exceeds the capacity and loses nothing', () => {
    expect(splitLoad(0, 8)).toEqual([]);
    expect(splitLoad(8, 8)).toEqual([8]);
    expect(splitLoad(20, 8)).toEqual([8, 8, 4]);
    expect(() => splitLoad(1, 0)).toThrow();
  });

  it('accelerates, cruises and brakes without going back or too fast', () => {
    for (const length of [0.5, 3, 40])
      for (const speed of [16, 30]) {
        const total = driveMinutes(length, speed);
        let last = 0;
        for (let t = 0; t <= total; t += total / 200) {
          const d = driveDistance(length, speed, t);
          expect(d).toBeGreaterThanOrEqual(last - 1e-9);
          expect(d - last).toBeLessThanOrEqual((speed * total) / 200 + 1e-6);
          last = d;
        }
        expect(driveDistance(length, speed, total)).toBe(length);
      }
  });

  it('gives every vehicle its own bay on a free floor', () => {
    expect(new Set(FLEET.map((v) => v.id)).size).toBe(FLEET.length);
    for (const v of FLEET) {
      expect(checkPoint(toWorld(v))).toBeNull();
      for (const u of FLEET)
        if (u !== v && u.floorId === v.floorId) expect(Math.hypot(u.x - v.x, u.z - v.z)).toBeGreaterThan(1.5);
    }
  });
});

describe('ground navigation', () => {
  it('keeps every route on the ground and clear of walls and machines', () => {
    expect(pairs.length).toBeGreaterThan(50);
    for (const [from, to] of pairs) {
      const path = transportRoute(from, to).legs.flatMap((l) => l.path);
      expect(checkPath(path), `${from} > ${to}`).toEqual([]);
    }
  });

  it('starts and ends at the stops and has no gaps', () => {
    for (const [from, to] of pairs) {
      const { legs, length } = transportRoute(from, to);
      const path = legs.flatMap((l) => l.path);
      const near = (p: readonly number[], q: readonly number[]) =>
        expect(Math.hypot(...p.map((v, i) => v - q[i]!))).toBeLessThan(0.01);
      near(path[0]!, toWorld(stopPlace(from, 'out')));
      near(path.at(-1)!, toWorld(stopPlace(to, 'in')));
      legs.slice(1).forEach((l, i) => near(l.path[0]!, legs[i]!.path.at(-1)!));
      expect(length).toBeCloseTo(pathLength(path), 1);
    }
  });

  it('turns gradually: no corner is sharper than a right angle between neighbouring points', () => {
    for (const [from, to] of pairs)
      for (const leg of transportRoute(from, to).legs.filter((l) => l.kind === 'drive'))
        for (let i = 2; i < leg.path.length; i++) {
          const [a, b, c] = [leg.path[i - 2]!, leg.path[i - 1]!, leg.path[i]!];
          const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[2] - a[2]) * (c[2] - b[2]);
          expect(dot, `${from} > ${to}`).toBeGreaterThan(-1e-6);
        }
  });

  it('changes floors only in a goods lift', () => {
    let rides = 0;
    for (const [from, to] of pairs) {
      const { legs } = transportRoute(from, to);
      for (const l of legs) {
        if (l.kind === 'lift') {
          rides++;
          const [queue, gate, inside, out, end] = l.path as [number, number, number][];
          // Past the gate and in, straight up or down on the platform, straight out.
          expect([queue![1], gate![1]]).toEqual([inside![1], inside![1]]);
          expect([inside![0], inside![2]]).toEqual([out![0], out![2]]);
          expect(out![1]).toBe(end![1]);
          expect([end![0], end![2]]).toEqual([gate![0], gate![2]]);
        } else
          for (let i = 1; i < l.path.length; i++)
            expect(Math.abs(l.path[i]![1] - l.path[i - 1]![1])).toBeLessThanOrEqual(0.25 + 1e-9);
      }
      if (transportMode(from, to) === 'LIFT')
        expect(legs.map((l) => l.kind)).toEqual(['drive', 'lift', 'drive']);
      if (transportMode(from, to) === 'CART') expect(legs.map((l) => l.kind)).toEqual(['drive']);
    }
    expect(rides).toBeGreaterThan(0);
  });

  it('crosses between buildings at ground level through the doors', () => {
    const yard = pairs.filter(([a, b]) => transportMode(a, b) === 'YARD');
    expect(yard.length).toBeGreaterThan(0);
    for (const [a, b] of yard) {
      const outside = transportPath(a, b).path.filter(([x]) => {
        const over = BUILDINGS.find((g) => Math.abs(x - g.position[0]) <= g.width / 2);
        return !over;
      });
      for (const [, y, z] of outside) {
        expect(y).toBeLessThanOrEqual(0.25);
        expect(Math.abs(z - LANE_Z)).toBeLessThan(1);
      }
    }
  });

  it('knows the ground: yard, ramps and floors', () => {
    for (const d of DOORS) {
      const [ox, oz] = OUTWARD[d.side];
      const y = (s: number) => groundY(d.x + ox * s, d.z + oz * s);
      expect(y(-1)).toBe(0.25);
      expect(y(RAMP_LENGTH / 2)).toBeCloseTo(0.125);
      expect(y(RAMP_LENGTH + 0.1)).toBe(0);
    }
    expect(floorHeightOf('F2-2')).toBeCloseTo(8.25);
  });

  it('notices flying, walls and machines', () => {
    const [x, , z] = toWorld(stopPlace('WVG-01', 'in'));
    expect(checkPoint([x, floorHeightOf('F2-2'), z])).toBeNull();
    expect(checkPoint([x, floorHeightOf('F2-2') + 1, z])).toBe('off the floor');
    expect(checkPoint([-35, 2, 0])).toBe('off the ground');
    expect(checkPoint([24, 0.25, 0])).toBe('through a wall');
    const m = MACHINES.find((i) => i.id === 'WVG-01')!;
    expect(checkPoint([m.x, floorHeightOf('F2-2'), m.z])).toMatch(/^through /);
  });

  it('drives around a machine that was moved, and says so when there is no way', () => {
    const [x, z] = stopSpot('WVG-01', 'out');
    const base = transportRoute('YRN-01', 'WVG-01');
    const aside = { 'WVG-04': { machineId: 'WVG-04', x: -14, z: -2, rotation: 0 } };
    expect(
      checkPath(
        transportRoute('YRN-01', 'WVG-01', aside).legs.flatMap((l) => l.path),
        aside,
      ),
    ).toEqual([]);
    const onTop = { 'WVG-04': { machineId: 'WVG-04', x, z: z + 1, rotation: 0 } };
    expect(() => transportRoute('WVG-01', 'TCL-01', onTop)).toThrow(RouteError);
    expect(() => transportRoute('WVG-01', 'TCL-01', onTop)).toThrow(/Weaving Machine 04/);
    expect(transportPath('WVG-01', 'TCL-01', onTop).path).toEqual([]);
    expect(transportRoute('YRN-01', 'WVG-01')).toEqual(base);
  });

  it('can be followed from any point of a route', () => {
    const { legs } = transportRoute('ASRS-01', 'FIN-01');
    const path = legs.flatMap((l) => l.path);
    const { point } = pointAlong(path, pathLength(path) / 2);
    expect(checkPoint(point)).toBeNull();
    expect(planRoute(stopPlace('DYE-01', 'in'), stopPlace('DYE-01', 'in')).length).toBe(0);
  });
});

describe('routes', () => {
  it('are cut where they turn back on themselves, so that a vehicle turns on the spot there', () => {
    const pieces = splitAtReversals([
      [0, 0],
      [5, 0],
      [5, 3],
      [5, 0.5],
      [2, 0.5],
    ]);
    expect(pieces).toEqual([
      [
        [0, 0],
        [5, 0],
        [5, 3],
      ],
      [
        [5, 3],
        [5, 0.5],
        [2, 0.5],
      ],
    ]);
    // A piece too short to drive is left out; the line still ends where it did.
    const short = splitAtReversals([
      [0, 0],
      [4, 0],
      [4.02, 0],
      [1, 0],
    ]);
    expect(short.length).toBe(2);
    expect(short.at(-1)!.at(-1)).toEqual([1, 0]);
    expect(
      splitAtReversals([
        [0, 0],
        [1, 0],
        [1, 1],
      ]),
    ).toHaveLength(1);
  });

  it('never ask a vehicle to drive round a turn back the way it came', () => {
    const places = MACHINES.slice(0, 40).map((m) => stopPlace(m.id, 'out'));
    for (let i = 0; i < places.length; i++)
      for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const route = planRoute(places[i]!, places[(i * 7 + 3) % places.length]!, undefined, { heading });
        for (const leg of route.legs) {
          if (leg.kind !== 'drive') continue;
          const p = leg.path;
          for (let k = 1; k < p.length - 1; k++) {
            const [ux, uz] = [p[k]![0] - p[k - 1]![0], p[k]![2] - p[k - 1]![2]];
            const [vx, vz] = [p[k + 1]![0] - p[k]![0], p[k + 1]![2] - p[k]![2]];
            expect(ux * vx + uz * vz).toBeGreaterThanOrEqual(-0.5 * Math.hypot(ux, uz) * Math.hypot(vx, vz));
          }
        }
      }
  });

  it('have no way through a door that is out of service', () => {
    const from = stopPlace('WVG-01', 'out');
    const to = stopPlace('PCK-01', 'in');
    expect(() => planRoute(from, to, undefined, { closed: ['F2-E'] })).toThrow(
      `${doorById.get('F2-E')!.name} is out of service`,
    );
    expect(planRoute(from, to).legs.length).toBeGreaterThan(0);
  });
});
