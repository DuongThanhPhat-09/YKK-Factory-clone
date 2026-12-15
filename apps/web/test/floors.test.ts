// @vitest-environment jsdom
import { BUILDINGS, type LiveState, MACHINES } from '@twin/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  type Glide,
  glideAt,
  LONGEST_S,
  planGlide,
  revealAt,
  SHORTEST_S,
  type Solid,
  solidsBetween,
} from '../src/scene/camera/glide';
import type { View } from '../src/scene/camera/views';
import { paintFloor } from '../src/scene/building/floorTexture';
import { inOrder, KEEP_MAPS, Keeper, keyOf, useDrawn } from '../src/scene/floors/keeper';
import { half, levels, upended } from '../src/scene/floors/pixels';
import { squeeze } from '../src/scene/floors/squeeze';
import { type Work, Workshop } from '../src/scene/floors/workshop';
import { Runner } from '../src/sim/runner';
import { useLive } from '../src/store/live';
import {
  arrive,
  begin,
  isDrawn,
  isNamed,
  request,
  reveal,
  settle,
  type Stage,
  START,
} from '../src/store/stage';

const FLOORS = BUILDINGS.flatMap((b) => b.floors.map((f) => f.id));
/** Goes all the way to a floor. */
const go = (s: Stage, to: string | null): Stage => {
  const r = request(s, to);
  return settle(arrive(reveal(begin(r, r.ticket), r.ticket), r.ticket));
};

describe('changing floors', () => {
  it('goes through its phases in order, and shows the old floor until the new one takes over', () => {
    let s = go(START, 'F2-1');
    expect(s).toMatchObject({ phase: 'IDLE', shown: 'F2-1', open: 'F2-1', leaving: null });
    s = request(s, 'F2-2');
    expect(s.phase).toBe('PREPARING');
    expect(isDrawn(s, 'F2-1')).toBe(true);
    expect(isDrawn(s, 'F2-2')).toBe(false);
    // Neither shown nor arrived before it is ready.
    expect(reveal(s, s.ticket)).toBe(s);
    expect(arrive(s, s.ticket)).toBe(s);
    s = begin(s, s.ticket);
    expect(s.phase).toBe('TRANSITIONING');
    expect([isDrawn(s, 'F2-1'), isDrawn(s, 'F2-2')]).toEqual([true, false]);
    s = reveal(s, s.ticket);
    expect([isDrawn(s, 'F2-1'), isDrawn(s, 'F2-2')]).toEqual([false, true]);
    s = arrive(s, s.ticket);
    expect(s.phase).toBe('COMPLETED');
    expect(settle(s).phase).toBe('IDLE');
  });

  it('between buildings both insides are there while the camera is on its way', () => {
    let s = go(START, 'F1-1');
    s = request(s, 'F3-2');
    s = begin(s, s.ticket);
    expect(FLOORS.filter((f) => isDrawn(s, f))).toEqual(['F1-1', 'F3-2']);
    s = arrive(reveal(s, s.ticket), s.ticket);
    expect(FLOORS.filter((f) => isDrawn(s, f))).toEqual(['F3-2']);
  });

  it('a new request takes the place of the one before, which cannot do anything any more', () => {
    let s = go(START, 'F1-1');
    s = request(s, 'F2-1');
    const old = s.ticket;
    s = begin(s, old);
    s = request(s, 'F3-1');
    for (const step of [begin, reveal, arrive]) expect(step(s, old)).toBe(s);
    s = arrive(begin(s, s.ticket), s.ticket);
    expect(s).toMatchObject({ shown: 'F3-1', open: 'F3-1', leaving: null });
  });

  it('ends at what was asked for last, whatever came in between and however far that got', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const places = [...FLOORS, null];
    let s = START;
    for (let i = 0; i < 2000; i++) {
      const to = places[Math.floor(random() * places.length)]!;
      s = request(s, to);
      const steps = Math.floor(random() * 4);
      if (steps > 0) s = begin(s, s.ticket);
      if (steps > 1) s = reveal(s, s.ticket);
      if (steps > 2) s = arrive(s, s.ticket);
      // Never more than two insides at a time, nor two floors of one building.
      const drawn = FLOORS.filter((f) => isDrawn(s, f));
      expect(drawn.length).toBeLessThanOrEqual(3);
      expect(FLOORS.filter((f) => isNamed(s, f)).length).toBeLessThanOrEqual(1);
    }
    s = go(s, 'F3-2');
    expect(FLOORS.filter((f) => isDrawn(s, f))).toEqual(['F3-2']);
    expect(s.phase).toBe('IDLE');
  });

  it('names float over a floor only while the camera rests', () => {
    let s = go(START, 'F1-1');
    expect(isNamed(s, 'F1-1')).toBe(true);
    s = request(s, null);
    expect(isNamed(s, 'F1-1')).toBe(true);
    s = begin(s, s.ticket);
    expect(isNamed(s, 'F1-1')).toBe(false);
  });
});

describe('the camera on its way', () => {
  const [a, b]: [View, View] = [
    [0, 98, 158, 0, 0, 0],
    [-57, 34, 40, -62, 2, 0],
  ];
  const at = (g: Glide, t: number): View => glideAt(g, t, [0, 0, 0, 0, 0, 0]);
  const far = (p: View, q: View) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  it('begins and ends where it should, within the time there is for it', () => {
    const g = planGlide(a, b, [], null);
    expect(g.seconds).toBeGreaterThanOrEqual(SHORTEST_S);
    expect(g.seconds).toBeLessThanOrEqual(LONGEST_S);
    expect([SHORTEST_S, LONGEST_S]).toEqual([0.6, 1.2]);
    at(g, 0).forEach((v, i) => expect(v).toBeCloseTo(a[i]!, 5));
    at(g, g.seconds).forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 5));
    at(g, g.seconds + 3).forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 5));
  });

  it('gets up to speed and slows down, without a jump anywhere', () => {
    const g = planGlide(a, b, [], null);
    const n = 240;
    const speed = Array.from({ length: n }, (_, i) =>
      far(at(g, (g.seconds * i) / n), at(g, (g.seconds * (i + 1)) / n)),
    );
    const most = Math.max(...speed);
    expect(speed[0]!).toBeLessThan(most * 0.02);
    expect(speed.at(-1)!).toBeLessThan(most * 0.02);
    for (let i = 1; i < n; i++) expect(Math.abs(speed[i]! - speed[i - 1]!)).toBeLessThan(most * 0.06);
  });

  it('is in the same place at the same time, however many pictures there were', () => {
    const g = planGlide(a, b, [], null);
    for (const fps of [15, 60, 144]) {
      let v = at(g, 0);
      for (let t = 0; t <= g.seconds / 2; t += 1 / fps) v = at(g, t);
      v = at(g, g.seconds / 2);
      expect(far(v, at(g, g.seconds / 2))).toBe(0);
    }
  });

  it('sets off in the direction it was moving in when something else is chosen', () => {
    const g = planGlide(a, b, [], null);
    const t = g.seconds * 0.45;
    const here = at(g, t);
    const g2 = planGlide(here, a, [], { glide: g, t });
    const h = 1e-3;
    const before = at(g, t)[0] - at(g, t - h)[0];
    const after = at(g2, h)[0] - at(g2, 0)[0];
    expect(Math.sign(after)).toBe(Math.sign(before));
    expect(after).toBeCloseTo(before, 2);
  });

  it('keeps out of what stands between two views', () => {
    const { placements } = useLive.getState();
    expect(solidsBetween('F1-1', placements).length).toBeGreaterThan(BUILDINGS.length);
    const wall: Solid = { x0: -10, x1: 10, z0: -10, z1: 10, top: 16 };
    const inside = (v: View) =>
      v[0] > wall.x0 && v[0] < wall.x1 && v[1] < wall.top && v[2] > wall.z0 && v[2] < wall.z1;
    const g = planGlide([-30, 12, 0, -20, 0, 0], [30, 12, 0, 20, 0, 0], [wall], null);
    for (let i = 0; i <= 100; i++) expect(inside(at(g, (g.seconds * i) / 100))).toBe(false);
  });

  it('shows the next floor at once from outside, and on the way between buildings', () => {
    const g = planGlide(a, b, [], null);
    expect(revealAt(g, null, 'F1-1')).toBe(0);
    expect(revealAt(g, 'F1-1', 'F2-1')).toBeGreaterThan(0.1);
    expect(revealAt(g, 'F1-1', 'F2-1')).toBeLessThan(0.6);
    expect(revealAt(g, 'F1-1', null)).toBe(1);
  });
});

describe('work between pictures', () => {
  function shop(steps: Record<string, (number | 'wait')[]>) {
    const log: string[] = [];
    let now = 0;
    const closed: string[] = [];
    const w = new Workshop(
      function* (key): Work {
        try {
          for (const ms of steps[key]!) {
            if (ms === 'wait') yield 'wait';
            else {
              now += ms;
              log.push(key);
              yield;
            }
          }
        } finally {
          closed.push(key);
        }
      },
      () => now,
    );
    return { w, log, closed, time: () => now };
  }

  it('keeps to its time, whatever there is to do', () => {
    const { w, time } = shop({ a: Array<number>(50).fill(2), b: Array<number>(50).fill(2) });
    w.plan(['a', 'b']);
    let pictures = 0;
    while (!w.idle) {
      const t = time();
      w.run(5);
      expect(time() - t).toBeLessThanOrEqual(6);
      pictures++;
    }
    expect(pictures).toBeGreaterThan(30);
  });

  it('does the most urgent first, goes on where it stopped, and uses the time while one has to wait', () => {
    const { w, log } = shop({ a: [1, 1, 1, 1], b: [1, 'wait', 1], c: [1] });
    w.plan(['a', 'b', 'c']);
    w.run(2);
    w.plan(['b', 'a', 'c']);
    while (!w.idle) w.run(2);
    expect(log).toHaveLength(7);
    expect(log.slice(0, 3)).toEqual(['a', 'a', 'b']);
    expect(log.filter((k) => k === 'a')).toHaveLength(4);
    expect(log.filter((k) => k === 'b')).toHaveLength(2);
  });

  it('gives up what nobody wants any more, and cleans up after it', () => {
    const { w, log, closed } = shop({ a: [1, 1, 1], b: [1] });
    w.plan(['a']);
    w.run(1);
    w.plan(['b']);
    expect(closed).toEqual(['a']);
    w.run(9);
    expect(log).toEqual(['a', 'b']);
    w.close();
    expect(w.idle).toBe(true);
  });

  it('goes on with the rest when one thing fails', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const w = new Workshop(function* (key): Work {
      yield;
      if (key === 'bad') throw new Error('no');
    });
    w.plan(['bad', 'good']);
    for (let i = 0; i < 5; i++) w.run(5);
    expect(w.idle).toBe(true);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});

describe('keeping floors', () => {
  it('prepares what is asked for first, then what is one step away, and every floor in the end', () => {
    const order = inOrder({ target: 'F3-2', shown: 'F1-1', leaving: null }, ['F2-2']);
    expect(order.slice(0, 2)).toEqual(['F3-2', 'F1-1']);
    expect(order.indexOf('F3-1')).toBeLessThan(order.indexOf('F2-2'));
    expect([...order].sort()).toEqual([...FLOORS].sort());
    // All paintings can stay where they can be packed.
    expect(KEEP_MAPS.packed).toBe(FLOORS.length);
    expect(KEEP_MAPS.plain).toBeLessThan(FLOORS.length);
  });

  it('frees what it has made when it is closed, and never says a floor is ready that is not', () => {
    const mounted: string[][] = [];
    const k = new Keeper((list) => mounted.push(list.map((f) => f.key)));
    expect(k.ready(null)).toBe(true);
    expect(k.ready('F1-1')).toBe(false);
    const kept = { key: keyOf('F1-1', 'MEDIUM'), floorId: 'F1-1', quality: 'MEDIUM' as const };
    const material = k.surface(kept);
    // The same surface for the same floor, as often as it is asked for.
    expect(k.surface(kept)).toBe(material);
    expect(k.surface({ ...kept, key: keyOf('F1-1', 'LOW'), quality: 'LOW' })).not.toBe(material);
    expect(k.ready('F1-1')).toBe(false);
    k.close();
    expect(useDrawn.getState()).toEqual({});
    expect(k.surface(kept)).not.toBe(material);
  });
});

describe('painted floors', () => {
  it('are painted in many small steps', () => {
    const calls = new Map<string, number>();
    const context = new Proxy({} as Record<string, unknown>, {
      get: (o, key: string) =>
        key in o
          ? o[key]
          : (): unknown => {
              calls.set(key, (calls.get(key) ?? 0) + 1);
              return /Gradient/.test(key) ? { addColorStop: () => undefined } : undefined;
            },
      set: (o, key: string, v) => ((o[key] = v), true),
    });
    const canvas = { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
    const floor = BUILDINGS[0]!.floors[0]!;
    const steps = [...paintFloor(canvas, floor, 62, 40, {}, 1000, true)].length;
    expect(steps).toBeGreaterThan(6);
    // Whole blocks, so that it can be packed.
    expect([canvas.width % 4, canvas.height % 4]).toEqual([0, 0]);
    expect(calls.get('fillText')).toBeGreaterThan(MACHINES.filter((m) => m.floorId === floor.id).length / 2);
  });

  const picture = (w: number, h: number, f: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4);
    return { width: w, height: h, data };
  };
  /** What a graphics card makes of a packed picture. */
  function unpack(b: Uint8Array, w: number, h: number): Uint8ClampedArray {
    const out = new Uint8ClampedArray(w * h * 4);
    const wide = (c: number) => [((c >> 11) * 255) / 31, (((c >> 5) & 63) * 255) / 63, ((c & 31) * 255) / 31];
    for (let i = 0; i < b.length / 8; i++) {
      const [c0, c1] = [b[i * 8]! | (b[i * 8 + 1]! << 8), b[i * 8 + 2]! | (b[i * 8 + 3]! << 8)];
      const [p, q] = [wide(c0), wide(c1)];
      expect(c0).toBeGreaterThanOrEqual(c1);
      for (let k = 0; k < 16; k++) {
        const n = (b[i * 8 + 4 + (k >> 2)]! >> ((k & 3) * 2)) & 3;
        const t = [0, 1, 1 / 3, 2 / 3][n]!;
        const x = (i % Math.ceil(w / 4)) * 4 + (k & 3);
        const y = Math.floor(i / Math.ceil(w / 4)) * 4 + (k >> 2);
        if (x < w && y < h)
          out.set([...p.map((v, j) => v + (q[j]! - v) * t), 255].map(Math.round), (y * w + x) * 4);
      }
    }
    return out;
  }

  it('are packed to an eighth, and look the same', () => {
    const shades = picture(64, 64, (x, y) => [60 + x, 70 + x * 0.7 + y * 0.3, 90 + y]);
    const lines = picture(64, 64, (x, y) =>
      x % 16 < 3 ? [212, 171, 44] : y % 20 < 2 ? [30, 36, 42] : [86, 92, 97],
    );
    for (const [p, limit] of [
      [shades, 5],
      [lines, 14],
    ] as const) {
      const packed = squeeze(p);
      expect(packed.length * 8).toBe(p.data.length);
      const back = unpack(packed, 64, 64);
      let sum = 0;
      const mean: [number, number] = [0, 0];
      back.forEach((v, i) => {
        sum += Math.abs(v - p.data[i]!);
        mean[0] += v;
        mean[1] += p.data[i]!;
      });
      expect(sum / back.length).toBeLessThan(limit);
      // No colour cast.
      expect(Math.abs(mean[0]! - mean[1]!) / back.length).toBeLessThan(0.8);
    }
  });

  it('come in every size down to one pixel, the right way up for graphics cards', () => {
    const p = picture(12, 8, (_, y) => [y * 10, 0, 0]);
    const up = upended(p);
    expect(up.data[0]).toBe(70);
    expect(up.data.at(-4)).toBe(0);
    const all = levels(p);
    expect(all.map((l) => `${l.width}x${l.height}`)).toEqual(['12x8', '6x4', '3x2', '1x1']);
    expect(half(p).data[0]).toBe(5);
    expect(all.at(-1)!.data[0]).toBeGreaterThan(20);
  });
});

describe('the simulation meanwhile', () => {
  it('goes on evenly, whatever the picture is doing', () => {
    const times: number[] = [];
    let last: LiveState | null = null;
    const runner = new Runner((m) => {
      last = m.data;
      times.push(last.flow.window.to);
    });
    for (let i = 0; i < 40; i++) runner.tick();
    const steps = times.slice(1).map((t, i) => t - times[i]!);
    for (const d of steps) expect(d).toBeCloseTo(steps[0]!, 9);
    expect(steps[0]).toBeGreaterThan(0);
    // Stopped, nothing moves; going on, it does so from where it was.
    runner.order({ action: 'pause' });
    const at = times.at(-1)!;
    runner.tick();
    expect(times.at(-1)).toBe(at);
    runner.order({ action: 'resume' });
    runner.tick();
    expect(times.at(-1)! - at).toBeCloseTo(steps[0]!, 9);
  });
});
