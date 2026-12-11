import {
  type BatchDto,
  checkPath,
  CONTAINER,
  DECK_Y,
  type FlowLive,
  PER_CONTAINER,
  standCount,
  type TraceNode,
  transportPath,
  VEHICLE_TYPE_IDS,
  type VehicleLive,
  VEHICLES,
  type Knot,
  type MotionPiece,
  motionBody,
  type Point3,
  vehicleAt,
} from '@twin/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { traceColumns } from '../src/components/TraceGraph';
import { viewFor } from '../src/scene/camera/views';
import { GOODS_KINDS, goodsModel, tintOf } from '../src/scene/flow/goods';
import {
  CATEGORY,
  categoryColor,
  inTheOpen,
  matches,
  NO_FILTER,
  onFloor,
  pathOf,
  STAND_CAPACITY,
  standing as place,
} from '../src/scene/flow/where';
import { shaftParts } from '../src/scene/building/Logistics';
import { FASTEST, MESSAGE_S, Playback } from '../src/scene/flow/playback';
import { onBoard, vehicleModel } from '../src/scene/flow/vehicles';
import { useUi } from '../src/store/ui';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
});

const batch = (id: string, p: Partial<BatchDto> = {}): BatchDto => ({
  id,
  material: 'YARN',
  product: null,
  quantity: 10,
  initialQuantity: 10,
  unit: 'kg',
  status: 'WAITING',
  machineId: 'WVG-01',
  departmentId: 'WVG',
  location: '',
  stage: null,
  destination: null,
  buffer: null,
  slot: null,
  createdAt: 0,
  updatedAt: 0,
  rejected: 0,
  ...p,
});
const flowOf = (batches: BatchDto[], machines: FlowLive['machines']) =>
  ({ batches, machines, transports: [], vehicles: [] }) as unknown as FlowLive;
const standing = (...args: Parameters<typeof place>) => place(...args).goods;
const queue = (waiting: string[], job: FlowLive['machines'][string]['job'] = null) => ({
  state: 'PROCESSING' as const,
  job,
  waiting,
  capacity: 10,
  length: waiting.length,
  coverMin: 0,
});
const every = () => true;

function bounds(parts: readonly { geometry: THREE.BufferGeometry }[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return box;
}

describe('goods', () => {
  it('has a model for every material, exactly the size of a container so that they stack', () => {
    for (const kind of GOODS_KINDS) {
      const box = bounds(goodsModel(kind));
      expect(box.min.y, kind).toBeGreaterThan(-0.01);
      expect(goodsModel(kind), kind).toBe(goodsModel(kind));
      if (kind === 'STAND' || kind === 'PALLET') continue;
      const size = box.getSize(new THREE.Vector3());
      expect(size.x, kind).toBeLessThanOrEqual(CONTAINER.length + 0.015);
      expect(size.z, kind).toBeLessThanOrEqual(CONTAINER.width + 0.015);
      expect(box.max.y, kind).toBeLessThanOrEqual(CONTAINER.height + 0.015);
    }
    expect(bounds(goodsModel('STAND')).max.y).toBeCloseTo(DECK_Y);
  });

  it('keeps the colour of a batch', () => {
    const of = () => tintOf('DYED_TAPE', 'BATCH-2026-000123', null, new THREE.Color()).getHex();
    expect(of()).toBe(of());
  });

  it('uses the colour code of the flow view', () => {
    expect(categoryColor('YARN', 'IN_TRANSIT')).toBe(CATEGORY.raw);
    expect(categoryColor('DYED_TAPE', 'PROCESSING')).toBe(CATEGORY.intermediate);
    expect(categoryColor('PACKAGED_ZIPPER', 'IN_STORAGE')).toBe(CATEGORY.finished);
    expect(categoryColor('YARN', 'WAITING')).toBe(CATEGORY.waiting);
    expect(categoryColor('YARN', 'BLOCKED')).toBe(CATEGORY.waiting);
    expect(categoryColor('YARN', 'REJECTED')).toBe(CATEGORY.rejected);
  });
});

describe('where goods stand', () => {
  it('draws only batches the server reports, on the stands of their machine', () => {
    const b = [batch('A'), batch('B')];
    const out = standing(flowOf(b, { 'WVG-01': queue(['A', 'B', 'GONE']) }), {}, every);
    expect(out.map((s) => s.batchId)).toEqual(['A', 'B']);
    for (const s of out)
      for (const [x, y, z] of s.spots) {
        expect(onFloor({ x, y, z }, 'F2-2')).toBe(true);
        expect(y).toBeGreaterThanOrEqual(8.25 + DECK_Y - 1e-9);
      }
  });

  it('shows quantity as a number of containers', () => {
    const count = (quantity: number) =>
      standing(flowOf([batch('A', { quantity })], { 'WVG-01': queue(['A']) }), {}, every)[0]?.spots.length ??
      0;
    expect(count(0)).toBe(0);
    expect(count(1)).toBe(1);
    expect(count(PER_CONTAINER.YARN * 3)).toBe(3);
  });

  it('stacks containers on stands without overlap, and limits how many are drawn', () => {
    const b = Array.from({ length: 60 }, (_, i) => batch(`B${i}`, { quantity: PER_CONTAINER.YARN * 4 }));
    const spots = standing(flowOf(b, { 'WVG-01': queue(b.map((x) => x.id)) }), {}, every).flatMap(
      (s) => s.spots,
    );
    expect(spots.length).toBeLessThanOrEqual(STAND_CAPACITY * (standCount('WVG-01') - 1));
    expect(spots.length).toBeGreaterThan(STAND_CAPACITY);
    expect(new Set(spots.map((p) => p.map((v) => v.toFixed(2)).join())).size).toBe(spots.length);
    for (const [x, y, z] of spots)
      expect(
        Math.abs(y - 8.25 - DECK_Y) < 1e-6 ||
          spots.some((p) => p[0] === x && p[2] === z && Math.abs(y - p[1] - CONTAINER.height) < 1e-6),
      ).toBe(true);
  });

  it('uses up input and fills output container by container as a job advances', () => {
    const counts = (progress: number) => {
      const job = {
        id: 'J',
        batchId: 'OUT',
        material: 'WOVEN_TAPE' as const,
        product: null,
        quantity: PER_CONTAINER.WOVEN_TAPE * 4,
        progress,
        rejected: 0,
        startedAt: 0,
        inputs: [{ batchId: 'IN', material: 'YARN' as const, quantity: PER_CONTAINER.YARN * 4, unit: 'kg' }],
      };
      const b = [
        batch('IN', { status: 'PROCESSING' }),
        batch('OUT', { material: 'WOVEN_TAPE', status: 'PROCESSING' }),
      ];
      const out = standing(flowOf(b, { 'WVG-01': queue([], job) }), {}, every);
      return ['IN', 'OUT'].map((id) => out.find((s) => s.batchId === id)?.spots.length ?? 0);
    };
    expect(counts(0)).toEqual([4, 0]);
    expect(counts(0.5)).toEqual([2, 2]);
    expect(counts(1)).toEqual([0, 4]);
  });

  it('shows rejects and goods on the dock', () => {
    const out = standing(
      flowOf(
        [
          batch('R', { status: 'REJECTED', machineId: 'WIN-01' }),
          batch('D', { material: 'PACKAGED_ZIPPER', machineId: 'ASRS-03', destination: 'DOCK' }),
        ],
        {},
      ),
      {},
      every,
    );
    expect(out.find((s) => s.batchId === 'R')!.kind).toBe('REJECT');
    expect(out.find((s) => s.batchId === 'D')!.floorId).toBeNull();
  });

  it('filters by product, material, status, department and id', () => {
    const b = batch('BATCH-2026-000777', { product: 'coil' });
    expect(matches(b, NO_FILTER)).toBe(true);
    expect(matches(b, { ...NO_FILTER, product: 'metal' })).toBe(false);
    expect(matches(batch('X'), { ...NO_FILTER, product: 'metal' })).toBe(true);
    expect(matches(b, { ...NO_FILTER, material: 'SLIDER' })).toBe(false);
    expect(matches(b, { ...NO_FILTER, status: 'REJECTED' })).toBe(false);
    expect(matches(b, { ...NO_FILTER, departmentId: 'PCK' })).toBe(false);
    expect(matches(b, { ...NO_FILTER, search: ' 777 ' })).toBe(true);
    expect(matches(b, { ...NO_FILTER, search: '778' })).toBe(false);
  });
});

describe('transport in 3D', () => {
  const routes = [
    ['ASRS-01', 'YRN-01'],
    ['WIN-01', 'DYE-01'],
    ['ASRS-02', 'CCH-01'],
    ['SLD-SORT-01', 'ASRS-01'],
    ['FIN-01', 'PSR-01'],
    ['ASRS-03', 'DOCK'],
  ] as const;

  it.each(routes)('%s to %s runs along the way the server plans', (from, to) => {
    const p = pathOf({ from, to }, {});
    expect(p.path).toEqual(transportPath(from, to, {}).path);
    expect(checkPath(p.path)).toEqual([]);
  });

  it('is out of doors between buildings, and on one floor within a department', () => {
    const open = pathOf({ from: 'ASRS-01', to: 'YRN-01' }, {}).path.map(([x, , z]) => inTheOpen({ x, z }));
    expect(open.some(Boolean)).toBe(true);
    expect(open[0]).toBe(false);
    for (const [x, y, z] of pathOf({ from: 'FIN-01', to: 'PSR-01' }, {}).path)
      expect(onFloor({ x, y, z }, 'F3-1')).toBe(true);
  });
});

describe('goods lifts in 3D', () => {
  const extent = (above: number | null) =>
    shaftParts([0, 1], above).flatMap(({ geometry }) => {
      const p = geometry.attributes['position']!;
      return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)] as const);
    });
  const inWay = (points: readonly (readonly [number, number, number])[]) =>
    points.filter(([x, y, z]) => y > 0.05 && Math.abs(x) < 1.3 && Math.abs(z) < 1.3);

  it('leaves the shaft free where the platform passes, up to where it is last seen', () => {
    const points = extent(7.6);
    expect(inWay(points)).toEqual([]);
    expect(Math.max(...points.map((p) => p[1]))).toBeGreaterThanOrEqual(7.5);
  });

  it('has its hoist over the last floor, clear of a loaded vehicle', () => {
    const hoist = inWay(extent(null));
    expect(hoist.length).toBeGreaterThan(0);
    expect(Math.min(...hoist.map((p) => p[1]))).toBeGreaterThan(2.5);
  });
});

describe('vehicles in 3D', () => {
  it('are exactly as large as the shared definitions say, and stand on the floor', () => {
    for (const type of VEHICLE_TYPE_IDS) {
      const { body, wheel, wheels, radius } = vehicleModel(type);
      const [l, w, h] = VEHICLES[type].size;
      const box = bounds(body);
      const size = box.getSize(new THREE.Vector3());
      expect(size.x, type).toBeCloseTo(l, 1);
      expect(size.z, type).toBeLessThanOrEqual(w + 0.02);
      expect(size.z, type).toBeGreaterThan(w - 0.15);
      expect(box.max.y, type).toBeLessThanOrEqual(h + 0.1);
      expect(box.min.y, type).toBeGreaterThan(0);
      const rim = bounds(wheel);
      expect(rim.max.y).toBeCloseTo(radius, 2);
      expect(rim.min.y).toBeCloseTo(-radius, 2);
      expect(wheels).toHaveLength(4);
    }
  });

  it('are the same objects however much they carry', () => {
    expect(vehicleModel('CART')).toBe(vehicleModel('CART'));
  });

  it('move containers one after another', () => {
    expect([0, 1, 2, 3].map((i) => onBoard(i, 0))).toEqual([0, 0, 0, 0]);
    expect([0, 1, 2, 3].map((i) => onBoard(i, 1.5))).toEqual([1, 0.5, 0, 0]);
    expect([0, 1, 2, 3].map((i) => onBoard(i, 4))).toEqual([1, 1, 1, 1]);
  });
});

describe('playback', () => {
  const vehicle = (p: Partial<VehicleLive> = {}): VehicleLive => ({
    id: 'CART-F2-2-1',
    type: 'CART',
    status: 'MOVING',
    note: null,
    floorId: 'F2-2',
    position: [0, 8.25, 0],
    heading: 0,
    speed: 16,
    motion: [],
    cargo: [],
    goal: 'SOURCE',
    from: null,
    to: null,
    transportId: null,
    batchId: null,
    material: null,
    product: null,
    containers: 0,
    aboard: 0,
    unloading: false,
    ...p,
  });
  /** A message about what happened from one simulated time to another. */
  const message = (from: number, to: number, samples: number, ...vehicles: VehicleLive[]) =>
    ({
      vehicles,
      samples,
      window: { from, to },
      batches: [],
      machines: {},
      transports: [],
    }) as unknown as FlowLive;
  /** Drives along a path, `s` metres from its start at time `t`, for each knot. Like the server, it ends once braked. */
  const drive = (path: Point3[], knots: Knot[], from = knots[0]![0]): MotionPiece[] => [
    {
      from,
      step: { kind: 'drive', path, knots, t0: knots[0]![0], t1: knots.at(-1)![0] + motionBody('CART').ramp },
    },
  ];
  const end = (v: VehicleLive, t = 1e6): Pick<VehicleLive, 'position' | 'heading'> => {
    const [x, y, z, heading] = vehicleAt(v, t);
    return { position: [x, y, z], heading };
  };
  const start = (v: VehicleLive) => vehicle(end(v, 0));
  const load = {
    batchId: 'B',
    material: 'YARN' as const,
    transportId: 'T',
    from: 'YRN-01',
    to: 'WVG-01',
    containers: 4,
  };
  const id = 'CART-F2-2-1';
  /** Drives 3 m, round a sharp corner and 1 m on, in a quarter of a minute: what the server sends. */
  const way: Point3[] = [
    [1, 8.25, 0],
    [4, 8.25, 0],
    [4, 8.25, 3],
  ];
  const corner = (() => {
    const v = vehicle({
      motion: drive(
        way,
        [
          [0, 0],
          [0.15, 5],
        ],
        0,
      ),
    });
    return { ...v, ...end(v) };
  })();
  const begin = (...first: VehicleLive[]) => {
    const p = new Playback();
    p.receive(message(0, 0, 0, ...first), 0);
    return p;
  };
  const run = (p: Playback, from: number, seconds: number, running = true) => {
    for (let t = 0; t < seconds; t += 1 / 60) p.tick(from + t, 1 / 60, running);
  };
  const ride = () => {
    const p = begin(start(corner));
    p.receive(message(0, 0.25, 8, corner), 0);
    return p;
  };

  it('draws each vehicle exactly where the server moves it, at the time shown', () => {
    const p = ride();
    for (let t = 0; t < 0.7; t += 1 / 60) {
      p.tick(t, 1 / 60, true);
      if (t === 0) expect(p.time).toBeLessThan(0.01);
      const m = p.vehicles.get(id)!;
      const [x, y, z, heading] = vehicleAt(corner, p.time);
      expect([m.x, m.y, m.z]).toEqual([x, y, z]);
      expect(m.heading).toBeCloseTo(heading, 9);
    }
    expect(p.vehicles.get(id)).toMatchObject({ x: corner.position[0], z: corner.position[2] });
  });

  it('keeps to the way round a corner instead of cutting across it', () => {
    const p = ride();
    const { axle } = motionBody('CART');
    const off = (x: number, z: number) =>
      Math.min(Math.hypot(Math.max(0, x - 4), z), Math.abs(x - 4) + Math.max(0, -z));
    let most = 0;
    let last = { ...p.vehicles.get(id)! };
    for (let t = 0; t < 0.7; t += 1 / 60) {
      p.tick(t, 1 / 60, true);
      const m = p.vehicles.get(id)!;
      expect(m.y).toBe(8.25);
      expect(Math.hypot(m.x - last.x, m.z - last.z)).toBeLessThan(0.3);
      // Off the straight parts by no more than its axles, which both stay on the way, take it.
      most = Math.max(most, Math.min(Math.abs(m.z), Math.abs(m.x - 4)));
      expect(off(m.x, m.z)).toBeLessThan(axle);
      last = { ...m };
    }
    // Straight from the first point to the last would have passed 1.5 m off the corner.
    expect(most).toBeLessThan(axle);
  });

  it('turns the short way round', () => {
    const p = begin(vehicle({ heading: 3 }));
    const turn: MotionPiece = {
      from: 0,
      step: { kind: 'turn', at: [0, 8.25, 0], heading: 3, to: -3, t0: 0, t1: 0.1 },
    };
    p.receive(message(0, 0.25, 8, vehicle({ heading: -3, motion: [turn] })), 0);
    for (let t = 0; t < 0.7; t += 1 / 60) {
      p.tick(t, 1 / 60, true);
      expect(Math.abs(p.vehicles.get(id)!.heading)).toBeGreaterThan(2.9);
    }
  });

  it('stands still while paused and goes on from there, never faster than a little over its speed', () => {
    const p = ride();
    run(p, 0, 0.2);
    const at = { ...p.vehicles.get(id)! };
    expect(at.x).toBeGreaterThan(1);
    run(p, 0.2, 3, false);
    expect(p.vehicles.get(id)).toEqual(at);
    // News that arrives meanwhile changes nothing on the way.
    p.receive(message(0.25, 0.25, 0, vehicle(end(corner))), 3);
    run(p, 3, 0.1, false);
    expect(p.vehicles.get(id)).toEqual(at);
    // Going on, it does not hurry to make up for the pause.
    let time = p.time;
    for (let t = 3.2; t < 4.2; t += 1 / 60) {
      p.tick(t, 1 / 60, true);
      expect(p.time - time).toBeLessThanOrEqual((FASTEST * (1 / 60) * 0.25) / MESSAGE_S + 1e-9);
      time = p.time;
    }
    expect(p.vehicles.get(id)).toMatchObject({ x: corner.position[0], z: corner.position[2] });
  });

  it('shows all vehicles at the same moment, at any speed', () => {
    // One behind the other, always 2 m apart, at 16 m a minute: at 1, 2 and 5 steps per message.
    const line: Point3[] = [
      [-10, 8.25, 0],
      [200, 8.25, 0],
    ];
    const knots = (dx: number): Knot[] => [
      [-1, 10 + dx - 16],
      [10, 10 + dx + 160],
    ];
    const at = (dx: number, t: number) => dx + 16 * t;
    const p = begin(vehicle(), vehicle({ id: 'B', position: [2, 8.25, 0] }));
    let clock = 0;
    for (const [i, steps] of [1, 5, 2, 5, 1, 1].entries()) {
      const to = clock + steps * 0.25;
      const a = vehicle({ position: [at(0, to), 8.25, 0], motion: drive(line, knots(0), clock) });
      const b = vehicle({ id: 'B', position: [at(2, to), 8.25, 0], motion: drive(line, knots(2), clock) });
      p.receive(message(clock, to, steps * 8, a, b), i / 2);
      clock = to;
      for (let t = i / 2; t < (i + 1) / 2; t += 1 / 60) {
        p.tick(t, 1 / 60, true);
        expect(p.vehicles.get('B')!.x - p.vehicles.get(id)!.x).toBeCloseTo(2, 9);
        expect(p.vehicles.get(id)!.x).toBeLessThanOrEqual(at(0, clock) + 1e-9);
      }
    }
    run(p, 3, 4);
    expect(p.vehicles.get(id)!.x).toBeCloseTo(at(0, clock));
  });

  it('never falls far behind', () => {
    const p = begin(vehicle());
    const line: Point3[] = [
      [0, 8.25, 0],
      [200, 8.25, 0],
    ];
    const knots: Knot[] = [
      [0, 0],
      [20, 320],
    ];
    for (let i = 0; i < 20; i++) {
      const [from, to] = [i * 0.25, (i + 1) * 0.25];
      p.receive(
        message(from, to, 8, vehicle({ position: [16 * to, 8.25, 0], motion: drive(line, knots, from) })),
        i / 2,
      );
      for (let t = i / 2; t < (i + 1) / 2; t += 1 / 60) p.tick(t, 1 / 60, true);
      // At most a message and a half behind what the server has reported.
      if (i > 4) expect(16 * to - p.vehicles.get(id)!.x).toBeLessThan(6);
    }
  });

  it('shows things where they are when messages were missed', () => {
    const p = ride();
    run(p, 0, 0.1);
    p.receive(message(1, 1.25, 8, vehicle({ position: [40, 0.25, 10] })), 1);
    expect(p.vehicles.get(id)).toMatchObject({ x: 40, y: 0.25, z: 10 });
  });

  it('leans only on a slope', () => {
    const ramp = vehicle({
      motion: drive(
        [
          [0, 0.25, 0],
          [2.6, 0, 0],
        ],
        [
          [0, 0],
          [0.12, 2.6],
        ],
      ),
    });
    const p = begin(start(ramp));
    p.receive(message(0, 0.25, 8, { ...ramp, ...end(ramp) }), 0);
    run(p, 0, 0.3);
    const { pitch } = p.vehicles.get(id)!;
    expect(pitch).toBeLessThan(0);
    expect(Math.abs(pitch)).toBeLessThan(0.12);
    // Not in a lift.
    const lift = vehicle({
      motion: drive(
        [
          [0, 0.25, 0],
          [0, 1.25, 0],
        ],
        [
          [0, 0],
          [0.2, 1],
        ],
      ),
    });
    const up = begin(start(lift));
    up.receive(message(0, 0.25, 8, { ...lift, ...end(lift) }), 0);
    run(up, 0, 0.3);
    expect(up.vehicles.get(id)!.pitch).toBe(0);
  });

  it('has every container in one place while a load is picked up', () => {
    const at = { position: [0, 8.25, 0] as [number, number, number] };
    const p = begin(vehicle({ ...at, transportId: 'T' }));
    // Half the load in this message.
    p.receive(message(0, 0.125, 4, vehicle({ ...at, ...load, aboard: 2, cargo: [0, 0, 0.125, 2] })), 0);
    expect(p.handled().get('T')).toBe(4);
    run(p, 0, 0.28);
    const [l] = p.vehicles.get(id)!.loads;
    expect(l).toMatchObject({ containers: 4, unloading: false, before: 0 });
    expect(l!.aboard).toBeGreaterThan(0.3);
    expect(l!.aboard).toBeLessThan(1.9);
    run(p, 0.28, 1);
    // The other half is drawn with the vehicle from now on, and not on the stand.
    expect(p.handled().get('T')).toBe(2);
    expect(p.vehicles.get(id)!.loads).toMatchObject([{ aboard: 2, before: 2 }]);
  });

  it('keeps a load on screen until it has been put down, and then the next', () => {
    const p = begin(vehicle({ ...load, unloading: true, aboard: 4 }));
    const next = { ...load, batchId: 'C', transportId: 'U', containers: 3 };
    const cargo = [0, 4, 0.0625, 2, 0.125, 0, 0.1875, 0, 0.25, 1];
    p.receive(message(0, 0.25, 8, vehicle({ ...next, aboard: 1, cargo })), 0);
    const seen = new Set<string>();
    for (let t = 0; t < 0.5; t += 1 / 60) {
      p.tick(t, 1 / 60, true);
      const { loads } = p.vehicles.get(id)!;
      expect(loads.map((l) => l.transportId)).toEqual(['T', 'U']);
      // Never both on the deck.
      expect(loads.filter((l) => l.aboard > 0).length).toBeLessThanOrEqual(1);
      for (const l of loads) if (l.aboard > 0) seen.add(l.batchId);
    }
    expect([...seen]).toEqual(['B', 'C']);
  });

  it('follows a load through a whole delivery', () => {
    const p = begin(vehicle({ ...load, unloading: true, aboard: 4 }));
    expect(p.vehicles.get(id)!.loads).toMatchObject([{ aboard: 4, before: 4, unloading: true }]);
    expect(p.handled().size).toBe(0);
    p.receive(message(0, 0.25, 8, vehicle({ cargo: [0, 4, 0.25, 0] })), 0);
    run(p, 0, 0.4);
    // Still shown by the vehicle: the goods at the machine are those of the last message.
    expect(p.vehicles.get(id)!.loads).toMatchObject([{ before: 4, unloading: true }]);
    run(p, 0.4, 1);
    expect(p.vehicles.get(id)!.loads).toEqual([]);
  });
});

describe('batch selection', () => {
  const ui = () => useUi.getState();
  beforeEach(() => ui().overview());

  it('opens the floor a batch is on and looks at its machine without selecting it', () => {
    ui().showBatch('B1', 'DYE-01');
    expect(ui()).toMatchObject({
      batchId: 'B1',
      entered: 'F2',
      floorId: 'F2-1',
      machineId: null,
      focusId: 'DYE-01',
    });
    expect(viewFor(ui(), {})).toEqual(viewFor({ ...ui(), focusId: null, machineId: 'DYE-01' }, {}));
  });

  it('shows the whole complex for goods between buildings', () => {
    ui().showBatch('B1', null);
    expect(ui()).toMatchObject({ batchId: 'B1', entered: null, showFlow: true, flowMode: 'live' });
  });

  it('keeps the batch while looking around, until a machine is selected', () => {
    ui().showBatch('B1', 'DYE-01');
    ui().setFloor('F2-2');
    expect(ui().batchId).toBe('B1');
    ui().selectMachine('WVG-01');
    expect(ui()).toMatchObject({ batchId: null, focusId: null, machineId: 'WVG-01' });
  });

  it('picks a product when the route view opens, and drops it on leaving', () => {
    ui().setFlowMode('route');
    expect(ui()).toMatchObject({ showFlow: true, route: 'coil' });
    ui().setFlowMode('live');
    expect(ui().route).toBeNull();
  });
});

describe('traceability graph', () => {
  const node = (id: string, level: number, p: Partial<BatchDto> = {}): TraceNode => ({
    batch: batch(id, p),
    level,
  });
  const nodes = [
    node('ME', 0),
    ...Array.from({ length: 30 }, (_, i) => node(`Y${i}`, -1)),
    node('S', -1, { material: 'SLIDER' }),
    node('OUT', 1, { material: 'WOVEN_TAPE' }),
  ];

  it('runs from raw material to finished goods', () => {
    expect(traceColumns(nodes, 'both').map((c) => c.level)).toEqual([-1, 0, 1]);
    expect(traceColumns(nodes, 'back').map((c) => c.level)).toEqual([-1, 0]);
    expect(traceColumns(nodes, 'forward').map((c) => c.level)).toEqual([0, 1]);
  });

  it('says how many batches it leaves out, and keeps every material', () => {
    const [before] = traceColumns(nodes, 'both');
    expect(before!.shown.length + before!.more).toBe(31);
    expect(before!.more).toBeGreaterThan(0);
    expect(before!.shown.some((n) => n.batch.material === 'SLIDER')).toBe(true);
  });
});
