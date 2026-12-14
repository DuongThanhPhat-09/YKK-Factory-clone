// @vitest-environment jsdom
import { buildingById, BUILDINGS, footprintRect, LIFT_HALF, LIFTS, MACHINES, PROFILES } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  siteScale,
  TOUR_STOPS,
  tourFloor,
  tourPath,
  tourShade,
  tourStill,
  tourStop,
  tourView,
} from '../src/scene/camera/tour';
import { floorY, viewFor } from '../src/scene/camera/views';
import { floorProps } from '../src/scene/environment/props';
import { useTour } from '../src/store/tour';
import { useUi } from '../src/store/ui';

interface Box {
  name: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}
const box = (name: string, x: number, z: number, hw: number, hd: number, y0: number, y1: number): Box => ({
  name,
  x0: x - hw,
  x1: x + hw,
  z0: z - hd,
  z1: z + hd,
  y0,
  y1,
});

/** Height of the inner walls of an open floor, and of a building that is closed with what stands on its roof. */
const WALL = 6.6;
const ROOF = 4;

/** Everything solid in the scene while a floor is open: the other buildings, the walls, machines, racks and lifts. */
function solids(open: string | null): Box[] {
  const out: Box[] = [];
  for (const b of BUILDINGS) {
    const [bx, bz] = b.position;
    const [hw, hd] = [b.width / 2, b.depth / 2];
    const floor = b.floors.find((f) => f.id === open);
    if (!floor) {
      out.push(box(b.id, bx, bz, hw + 0.5, hd + 0.5, 0, b.floors.length * b.floorHeight + ROOF));
      continue;
    }
    const y = floorY(b.id, floor.id);
    out.push(box(`${floor.id} floor`, bx, bz, hw, hd, 0, y));
    for (const s of [-1, 1]) {
      out.push(box(`${floor.id} wall x`, bx + s * hw, bz, 0.8, hd, 0, y + WALL));
      out.push(box(`${floor.id} wall z`, bx, bz + s * hd, hw, 0.8, 0, y + WALL));
    }
    for (const m of MACHINES.filter((x) => x.floorId === floor.id)) {
      const r = footprintRect({ machineId: m.id, x: m.x, z: m.z, rotation: m.rotation });
      out.push({
        name: m.id,
        x0: r.x0 + bx,
        x1: r.x1 + bx,
        z0: r.z0 + bz,
        z1: r.z1 + bz,
        y0: y,
        y1: y + PROFILES[m.type].height,
      });
    }
    for (const l of LIFTS.filter((x) => x.buildingId === b.id))
      out.push(box(`${b.id} lift`, bx + l.x, bz + l.z, LIFT_HALF + 0.2, LIFT_HALF + 0.2, 0, y + 6.5));
  }
  return out;
}
const gap = (b: Box, x: number, y: number, z: number) =>
  Math.hypot(
    Math.max(b.x0 - x, 0, x - b.x1),
    Math.max(b.y0 - y, 0, y - b.y1),
    Math.max(b.z0 - z, 0, z - b.z1),
  );

describe('the tour', () => {
  const path = tourPath();
  const STEP = 1 / 30;
  const times = Array.from({ length: Math.floor(path.length / STEP) }, (_, i) => i * STEP);

  it('calls at every part of the factory in order, and ends where it began', () => {
    expect(TOUR_STOPS).toHaveLength(10);
    const order = [...new Set(times.map((t) => tourStop(path, t)))];
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // A stop is not announced before its floor is open.
    for (const o of path.opens) expect(tourStop(path, o.t)).toBe(tourStop(path, o.t - 0.1) + 1);
    const floors = times.map((t) => tourFloor(path, t)).filter((f, i, all) => i === 0 || f !== all[i - 1]);
    expect(floors).toEqual([null, 'F1-1', 'F2-2', 'F2-1', 'F3-2', 'F3-1', null]);
    const home = viewFor(
      {
        machineId: null,
        focusId: null,
        entered: null,
        floorId: null,
        departmentId: null,
        preset: 'overview',
        closeUp: false,
      },
      {},
    );
    expect(tourView(path, 0)).toEqual(home);
    tourView(path, path.length).forEach((v, i) => expect(v).toBeCloseTo(home![i]!, 6));
    expect(path.length).toBeGreaterThan(90);
    expect(path.length).toBeLessThan(240);
  });

  it.each([1.6, 0.6])('keeps clear of walls, machines, racks and lifts (window %s)', (aspect) => {
    const p = tourPath(aspect);
    const byFloor = new Map<string | null, Box[]>();
    const near: string[] = [];
    for (const t of times) {
      const open = tourFloor(p, t);
      if (!byFloor.has(open)) byFloor.set(open, solids(open));
      const [x, y, z] = tourView(p, t);
      for (const b of byFloor.get(open)!) {
        const d = gap(b, x, y, z);
        if (d < 0.9) near.push(`${t.toFixed(1)} s ${b.name} ${d.toFixed(2)}`);
      }
      expect(y).toBeGreaterThan(4);
    }
    expect([...new Set(near.map((n) => n.replace(/^\S+ s /, '').replace(/ \S+$/, '')))]).toEqual([]);
    expect(near).toEqual([]);
  });

  it('keeps clear of the benches, tanks and shelves that stand around', () => {
    const tri = new THREE.Triangle();
    const eye = new THREE.Vector3();
    const on = new THREE.Vector3();
    const near = new Set<string>();
    for (const id of new Set(path.opens.map((o) => o.floorId))) {
      if (!id) continue;
      const b = buildingById.get(id.slice(0, 2) as 'F1')!;
      const floor = b.floors.find((f) => f.id === id)!;
      const eyes = times
        .filter((t, i) => i % 6 === 0 && tourFloor(path, t) === id)
        .map((t) => tourView(path, t))
        .map(([x, y, z]) => [x - b.position[0], y - floorY(b.id, id), z - b.position[1]] as const)
        .filter(([, y]) => y < 8);
      expect(eyes.length).toBeGreaterThan(20);
      for (const part of floorProps(floor, b.width, b.depth)) {
        const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
        const p = g.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i += 3) {
          tri.setFromAttributeAndIndices(p, i, i + 1, i + 2);
          for (const e of eyes) {
            if (Math.abs(tri.a.x - e[0]) > 4 || Math.abs(tri.a.z - e[2]) > 4) continue;
            if (tri.closestPointToPoint(eye.set(...e), on).distanceTo(eye) < 1)
              near.add(`${id} ${e.map((v) => v.toFixed(0)).join(' ')}`);
          }
        }
      }
    }
    expect([...near]).toEqual([]);
  });

  it('is over the roof whenever a floor opens, so that the camera is never shut in', () => {
    for (const o of path.opens) {
      const [x, y, z] = tourView(path, o.t);
      for (const b of BUILDINGS) {
        const inside =
          Math.abs(x - b.position[0]) < b.width / 2 + 1 && Math.abs(z - b.position[1]) < b.depth / 2 + 1;
        if (inside) expect(y).toBeGreaterThan(b.floors.length * b.floorHeight + ROOF);
      }
      expect(tourShade(path, o.t)).toBe(1);
      expect(tourShade(path, o.t - 1)).toBe(0);
      expect(tourShade(path, o.t + 1)).toBe(0);
    }
  });

  it('moves and turns gently, without a jump', () => {
    let worst = { speed: 0, inside: 0, turn: 0, jerk: 0 };
    let was: { p: number[]; d: number[]; v: number[] } | null = null;
    for (const t of times) {
      const v = tourView(path, t);
      const p = v.slice(0, 3);
      const len = Math.hypot(v[3] - v[0], v[4] - v[1], v[5] - v[2]);
      const d = [0, 1, 2].map((i) => (v[i + 3]! - v[i]!) / len);
      if (was) {
        const vel = p.map((x, i) => (x - was!.p[i]!) / STEP);
        const speed = Math.hypot(...vel);
        const turn =
          (Math.acos(
            Math.min(
              1,
              d.reduce((s, x, i) => s + x * was!.d[i]!, 0),
            ),
          ) *
            180) /
          Math.PI /
          STEP;
        const jerk = Math.hypot(...vel.map((x, i) => x - was!.v[i]!));
        const low = v[1] - (tourFloor(path, t)?.endsWith('2') ? 8 : 0) < 6;
        worst = {
          speed: Math.max(worst.speed, speed),
          inside: low ? Math.max(worst.inside, speed) : worst.inside,
          turn: Math.max(worst.turn, turn),
          jerk: t > STEP * 2 ? Math.max(worst.jerk, jerk) : 0,
        };
        was = { p, d, v: vel };
      } else was = { p, d, v: [0, 0, 0] };
    }
    expect(worst.speed).toBeLessThan(32);
    expect(worst.inside).toBeLessThan(4.5);
    // Degrees a second.
    expect(worst.turn).toBeLessThan(22);
    // Change of speed from one frame to the next, in metres a second.
    expect(worst.jerk).toBeLessThan(1);
  });

  it('steps back for a narrow window as the camera does, and has a still view of each stop', () => {
    expect(siteScale(1.9)).toBe(1);
    expect(siteScale(0.5)).toBe(1.8);
    TOUR_STOPS.forEach((_, i) => {
      const t = tourStill(path, i);
      const s = path.stops[path.at.indexOf(t)];
      expect(s).toBe(i);
    });
    // Inside, the still views are the low ones.
    for (const i of [1, 2, 3, 4, 5, 6, 7]) {
      const t = tourStill(path, i);
      const id = tourFloor(path, t)!;
      const y = tourView(path, t)[1] - floorY(id.slice(0, 2) as 'F1', id);
      expect(y).toBeLessThan(6);
      expect(buildingById.has(id.slice(0, 2) as 'F1')).toBe(true);
    }
  });
});

describe('tour controls', () => {
  beforeEach(() => useTour.setState({ state: 'off', stop: 0 }));

  it('starts, pauses, resumes and stops, and ignores what makes no sense', () => {
    const s = () => useTour.getState();
    s().pause();
    s().resume();
    expect(s().state).toBe('off');
    s().start();
    expect(s().state).toBe('running');
    useTour.setState({ stop: 4 });
    s().start();
    expect(s().stop).toBe(4);
    s().pause();
    expect(s().state).toBe('paused');
    s().resume();
    expect(s().state).toBe('running');
    s().end();
    expect(s().state).toBe('off');
    s().start();
    expect(s().stop).toBe(0);
  });

  it('opens floors without moving the camera by itself', () => {
    const tick = useUi.getState().cameraTick;
    useUi.getState().showFloor('F2-1');
    expect(useUi.getState()).toMatchObject({ entered: 'F2', floorId: 'F2-1', machineId: null });
    useUi.getState().showFloor(null);
    expect(useUi.getState()).toMatchObject({ entered: null, floorId: null });
    expect(useUi.getState().cameraTick).toBe(tick);
  });
});
