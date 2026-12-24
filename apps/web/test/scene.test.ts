import {
  footprintRect,
  DEFAULT_ROUTES,
  MACHINE_STATUSES,
  MACHINES,
  type MachineStatus,
  PROFILES,
  slotCount,
  WAREHOUSES,
} from '@twin/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { machineView, viewFor, type ViewState } from '../src/scene/camera/views';
import { buildNetwork, hopsOnLane, LANE, LANES, pointAlong } from '../src/scene/effects/network';
import { buildLinks, floorPath } from '../src/scene/effects/routes';
import { setupFor } from '../src/scene/environment/presets';
import type { Lod, Part } from '../src/scene/kit';
import { advanceDrive, type Drive, driveOf, PACE } from '../src/scene/machines/drive';
import { machineModel, type ModelType, variantOf } from '../src/scene/machines/index';
import { slotPosition } from '../src/scene/warehouse/slots';
import { useLive } from '../src/store/live';
import { useUi } from '../src/store/ui';

// The stores remember settings in the browser.
vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
});

const modelled = MACHINES.filter((m) => m.type !== 'asrs');
const models = [...new Map(modelled.map((m) => [`${m.type}:${variantOf(m)}`, m])).values()];
const triangles = (parts: Part[]) =>
  parts.reduce((n, p) => {
    const g = p.geometry;
    return n + (g.index ? g.index.count : g.attributes['position']!.count) / 3;
  }, 0);

describe('machine models', () => {
  it('gives every machine a model with something that moves', () => {
    for (const m of modelled) {
      const model = machineModel(m.type as ModelType, variantOf(m), 1);
      expect(model.fixed.length, m.id).toBeGreaterThan(0);
      expect(model.moving.length + model.flows.length, m.id).toBeGreaterThan(0);
    }
  });

  it.each(models.map((m) => [`${m.type}:${variantOf(m)}`, m] as const))(
    '%s stays inside its footprint and height',
    (_, m) => {
      const { footprint, height } = PROFILES[m.type];
      const box = new THREE.Box3();
      for (const p of machineModel(m.type as ModelType, variantOf(m), 1).fixed) {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox!);
      }
      const slack = 0.3;
      expect(box.max.x).toBeLessThan(footprint[0] / 2 + slack);
      expect(box.min.x).toBeGreaterThan(-footprint[0] / 2 - slack);
      expect(box.max.z).toBeLessThan(footprint[1] / 2 + slack);
      expect(box.min.z).toBeGreaterThan(-footprint[1] / 2 - slack);
      expect(box.min.y).toBeGreaterThan(-0.05);
      expect(box.max.y).toBeLessThan(height + 0.8);
    },
  );

  it('has finite geometry within its triangle budget, and less of it in LOW', () => {
    const total = (m: (typeof models)[number], lod: Lod) => {
      const model = machineModel(m.type as ModelType, variantOf(m), lod);
      for (const p of model.fixed) {
        const a = p.geometry.attributes['position']!.array;
        expect(
          a.every((x) => Number.isFinite(x)),
          m.type,
        ).toBe(true);
      }
      return triangles(model.fixed) + model.moving.reduce((n, x) => n + triangles(x.parts) * x.at.length, 0);
    };
    for (const m of models) {
      expect(total(m, 2), m.type).toBeLessThan(110_000);
      expect(total(m, 0), m.type).toBeLessThan(total(m, 1));
    }
  });

  it('draws each model with a few shared surfaces, however much detail it has', () => {
    // One draw call per surface and moving part: detail adds triangles, not draw calls.
    for (const m of models) {
      const model = machineModel(m.type as ModelType, variantOf(m), 2);
      expect(model.fixed.length, m.type).toBeLessThanOrEqual(9);
      for (const x of model.moving) expect(x.parts.length, m.type).toBeLessThanOrEqual(6);
    }
  });

  it('builds each model once', () => {
    expect(machineModel('loom')).toBe(machineModel('loom'));
    expect(machineModel('loom', '', 0)).not.toBe(machineModel('loom', '', 1));
  });
});

describe('machine animation', () => {
  const ID = 'WVG-01';
  const set = (status: MachineStatus, running = true, state = 'PROCESSING') =>
    useLive.setState({
      connection: 'open',
      live: {
        running,
        speed: 1,
        machines: { [ID]: { status } },
        flow: { machines: { [ID]: { state } } },
      } as never,
    });
  const run = (d: Drive, seconds: number) => {
    const before = d.time;
    for (let i = 0; i < seconds * 60; i++) advanceDrive(d, ID, 1 / 60);
    return d.time - before;
  };
  beforeEach(() => set('RUNNING'));

  it('runs only in RUNNING and WARNING', () => {
    for (const s of MACHINE_STATUSES) expect(PACE[s] > 0).toBe(s === 'RUNNING' || s === 'WARNING');
  });

  it('follows the live status: slower on a warning, stopped on a fault, resumed on recovery', () => {
    const d = { ...driveOf(ID) };
    run(d, 5);
    const normal = run(d, 5);
    set('WARNING');
    run(d, 5);
    expect(run(d, 5)).toBeLessThan(normal * 0.7);
    for (const s of ['FAULT', 'IDLE', 'MAINTENANCE', 'OFFLINE'] as const) {
      set(s);
      run(d, 5);
      expect(run(d, 5), s).toBe(0);
    }
    set('RUNNING');
    run(d, 5);
    expect(run(d, 5)).toBeCloseTo(normal, 1);
  });

  it('stands still without a production job', () => {
    const d = { ...driveOf(ID) };
    run(d, 5);
    set('RUNNING', true, 'WAITING_FOR_MATERIAL');
    run(d, 5);
    expect(run(d, 5)).toBe(0);
  });

  it('freezes when the simulation is paused', () => {
    const d = { ...driveOf(ID) };
    run(d, 5);
    set('RUNNING', false);
    run(d, 5);
    expect(run(d, 5)).toBe(0);
  });
});

describe('camera', () => {
  it('never stands inside a machine or below the floor', () => {
    for (const m of MACHINES)
      for (const closeUp of [false, true]) {
        const v = machineView(m.id, {}, closeUp);
        expect(v.every(Number.isFinite), m.id).toBe(true);
        expect(v[1], m.id).toBeGreaterThan(1);
        for (const o of MACHINES.filter((x) => x.floorId === m.floorId && x.type !== 'asrs')) {
          const r = footprintRect({ machineId: o.id, x: o.x, z: o.z, rotation: o.rotation });
          const inside =
            v[0] > r.x0 && v[0] < r.x1 && v[2] > r.z0 && v[2] < r.z1 && v[1] < PROFILES[o.type].height;
          expect(inside, `${m.id} camera inside ${o.id}`).toBe(false);
        }
      }
  });

  it('moves closer for a close-up and looks at the machine', () => {
    const far = machineView('WVG-01', {});
    const near = machineView('WVG-01', {}, true);
    const dist = (v: number[]) => Math.hypot(v[0]! - v[3]!, v[1]! - v[4]!, v[2]! - v[5]!);
    expect(dist(near)).toBeLessThan(dist(far));
    const moved = machineView('WVG-01', { 'WVG-01': { machineId: 'WVG-01', x: 3, z: 4, rotation: 90 } });
    expect([moved[3], moved[5]]).toEqual([3, 4]);
  });

  it('views the upper floor from higher up, and leaves a free camera alone', () => {
    const s: ViewState = {
      machineId: null,
      focusId: null,
      entered: 'F2',
      floorId: 'F2-1',
      departmentId: null,
      preset: 'F2',
      closeUp: false,
    };
    expect(viewFor({ ...s, floorId: 'F2-2' }, {})![4]).toBeGreaterThan(viewFor(s, {})![4]);
    expect(viewFor({ ...s, entered: null, preset: 'free' }, {})).toBeNull();
  });
});

describe('material flow', () => {
  const net = buildNetwork(DEFAULT_ROUTES);
  const hop = (from: string, to: string) => net.hops.filter((h) => h.from === from && h.to === to);

  it('lists a movement shared by several products once', () => {
    expect(hop('WH1', 'WVG').map((h) => h.products)).toEqual([['coil', 'plastic', 'metal']]);
    expect(hop('COL1', 'PCK').map((h) => h.products)).toEqual([['coil']]);
    expect(new Set(net.hops.map((h) => h.key)).size).toBe(net.hops.length);
  });

  it('sends dyed tape to chain making, as the simulation does', () => {
    expect(hop('DYE', 'PCK')).toEqual([]);
    for (const [to, product] of [
      ['COL1', 'coil'],
      ['VIS', 'plastic'],
      ['MET', 'metal'],
    ] as const)
      expect(hop('DYE', to).map((h) => h.products)).toEqual([[product]]);
  });

  it('runs along the axes, and between buildings only on a lane at ground level', () => {
    for (const h of net.hops)
      for (let i = 1; i < h.path.length; i++) {
        const [a, b] = [h.path[i - 1]!, h.path[i]!];
        expect(a.filter((v, k) => Math.abs(v - b[k]!) > 0.01).length, h.key).toBe(1);
        for (const g of LANES)
          if (Math.min(a[0], b[0]) < g.to && Math.max(a[0], b[0]) > g.from) {
            expect(a[1]).toBeLessThan(1);
            expect(Math.abs(a[2] - LANE.z)).toBeLessThan(LANE.width / 2);
          }
      }
    for (const g of LANES) expect(hopsOnLane(net.hops, g).length).toBeGreaterThan(0);
  });

  it('draws each stretch of conveyor once', () => {
    const keys = net.segments.map((s) => JSON.stringify([s.a, s.b]));
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of net.segments) expect(s.products.length).toBeGreaterThan(0);
  });

  it('moves goods from one end of a path to the other', () => {
    const p = new THREE.Vector3();
    for (const h of net.hops) {
      pointAlong(h.path, 0, p);
      expect(p.toArray()).toEqual(h.path[0]);
      pointAlong(h.path, h.length, p);
      p.toArray().forEach((v, i) => expect(v).toBeCloseTo(h.path.at(-1)![i]!));
    }
  });

  it('routes around a machine that stands in the way', () => {
    const a = { x0: 0, x1: 2, z0: 0, z1: 2 };
    const b = { x0: 20, x1: 22, z0: 10, z1: 12 };
    const wall = { x0: 10, x1: 12, z0: -2, z1: 8 };
    const path = floorPath(a, b, [wall]);
    for (let i = 1; i < path.length; i++)
      for (let t = 0; t <= 1; t += 0.05) {
        const x = path[i - 1]![0] + (path[i]![0] - path[i - 1]![0]) * t;
        const z = path[i - 1]![1] + (path[i]![1] - path[i - 1]![1]) * t;
        expect(x > wall.x0 && x < wall.x1 && z > wall.z0 && z < wall.z1).toBe(false);
      }
  });

  it('links the machines of every floor', () => {
    for (const floorId of new Set(MACHINES.map((m) => m.floorId))) {
      const links = buildLinks(floorId, {});
      expect(links.length, floorId).toBeGreaterThan(0);
      for (const l of links) {
        expect(l.path.length).toBeGreaterThan(1);
        expect(l.from.floorId).toBe(floorId);
        expect(l.to.floorId).toBe(floorId);
      }
    }
  });
});

describe('warehouse', () => {
  it('gives every slot its own place in the rack', () => {
    for (const w of WAREHOUSES) {
      const n = slotCount(w);
      const places = new Set(
        Array.from({ length: n }, (_, i) => {
          const { x, y, z } = slotPosition(w, i);
          return `${x},${y},${z}`;
        }),
      );
      expect(places.size).toBe(n);
    }
  });
});

describe('lighting', () => {
  it('lights windows only at night', () => {
    for (const inside of [true, false]) {
      expect(setupFor('NIGHT', inside).night).toBe(1);
      expect(setupFor('DAY', inside).night).toBe(0);
      expect(setupFor('INSPECTION', inside).night).toBe(0);
    }
  });
});

describe('navigation', () => {
  const ui = () => useUi.getState();

  it('enters a building, changes floor and leaves', () => {
    ui().enter('F2');
    expect([ui().entered, ui().floorId]).toEqual(['F2', 'F2-1']);
    ui().setFloor('F2-2');
    expect(ui().floorId).toBe('F2-2');
    ui().leave();
    expect([ui().entered, ui().building]).toEqual([null, 'F2']);
  });

  it('opens the right floor for a machine and moves in close on a double click', () => {
    ui().focusMachine('WVG-03');
    expect([ui().entered, ui().floorId, ui().closeUp]).toEqual(['F2', 'F2-2', true]);
    ui().resetView();
    expect([ui().machineId, ui().closeUp]).toEqual(['WVG-03', false]);
  });

  it('shows the flow when a product is chosen, and remembers the lighting', () => {
    expect(ui().showFlow).toBe(false);
    ui().setRoute('metal');
    expect(ui().showFlow).toBe(true);
    ui().setLighting('NIGHT');
    expect(localStorage.getItem('twin.lighting')).toBe('NIGHT');
  });
});
