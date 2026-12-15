// @vitest-environment jsdom
import { lengthOf, PEOPLE, type PersonStep, type Point3, WALKS } from '@twin/shared';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { anchorAt } from '../src/scene/people/anchors';
import {
  type Around,
  BLEND_S,
  BODY,
  BONES,
  BOX,
  CARTON,
  type Figure,
  figureAt,
  gaitOf,
  newFigure,
  SECONDS,
  slowed,
} from '../src/scene/people/pose';
import { glance } from '../src/scene/people/time';
import { type LiveState } from '@twin/shared';
import { Runner } from '../src/sim/runner';

type Drive = Extract<PersonStep, { kind: 'drive' }>;
type Rest = Extract<PersonStep, { kind: 'rest' }>;
const FRAME = 1 / 60 / SECONDS;
const bone = (f: Figure, name: (typeof BONES)[number]) => f.position[BONES.indexOf(name)]!;
const turned = (f: Figure, name: (typeof BONES)[number]) =>
  new THREE.Euler().setFromQuaternion(f.rotation[BONES.indexOf(name)]!, 'YXZ');

/** A way walked at an even pace, with time to stand still at both ends. */
function walk(path: Point3[], speed = 20): Drive {
  const len = lengthOf(path);
  return {
    kind: 'drive',
    path,
    knots: [
      [0.02, 0],
      [0.02 + len / speed, len],
    ],
    t0: 0,
    t1: 0.04 + len / speed,
  };
}
const straight = walk([
  [0, 0, 0],
  [12.4, 0, 0],
]);
const corner = walk([
  [0, 0, 0],
  [4, 0, 0],
  [4.3, 0, 0.05],
  [4.45, 0, 0.3],
  [4.5, 0, 0.6],
  [4.5, 0, 5],
]);
const rest = (what: Rest['do'], seconds: number, more: Partial<Rest> = {}): Rest => ({
  kind: 'rest',
  at: [0, 0, 0],
  heading: 0,
  t0: 0,
  t1: seconds / SECONDS,
  do: what,
  spot: 'x',
  ...more,
});

/** What everybody does for a while, one after another. */
let all: PersonStep[][] = [];
beforeAll(() => {
  let last: LiveState | null = null;
  const runner = new Runner((m) => {
    last = m.data;
  });
  const found = PEOPLE.map(() => new Map<number, PersonStep>());
  for (let i = 0; i < 12 * 32; i++) {
    runner.tick();
    last!.flow.people!.forEach((p, k) => p.steps.forEach((s) => found[k]!.set(s.t0, s)));
  }
  all = found.map((m) => [...m.values()].sort((a, b) => a.t0 - b.t0));
}, 60_000);
/** Calls `f` for every picture of what somebody does. */
function play(i: number, f: (fig: Figure, step: PersonStep, t: number) => void): void {
  const steps = all[i]!;
  const fig = newFigure();
  steps.forEach((step, n) => {
    const around: Around = { prev: steps[n - 1], next: steps[n + 1] };
    if (step.kind === 'rest') around.anchor = anchorAt(PEOPLE[i]!.floorId, step.spot);
    for (let t = step.t0; t < Math.min(step.t1, step.t0 + 2); t += FRAME)
      f(figureAt(step, t, i, fig, around), step, t);
  });
}

describe('walking', () => {
  it('takes strides that fit the way and the speed: as many metres on foot as on the way', () => {
    const len = lengthOf(straight.path);
    const { n, stride } = gaitOf(len);
    expect((n * stride) / 2).toBeCloseTo(len, 6);
    // Two steps of a grown-up, about one a second.
    expect(stride).toBeGreaterThan(1.1);
    expect(stride).toBeLessThan(1.4);
    const f = newFigure();
    let landed = 0;
    const was = [true, true];
    const from = [0, 0];
    for (let t = 0; t < straight.t1; t += FRAME) {
      figureAt(straight, t, 0, f);
      f.feet.forEach((q, k) => {
        if (q.down && !was[k] && Math.abs(q.x - from[k]!) > 0.1) {
          landed++;
          from[k] = q.x;
        }
        was[k] = q.down;
      });
    }
    // Every step once, and one more to stand with the feet side by side.
    expect(landed).toBe(n + 1);
  });

  it('is the same at any speed: a step takes less time, and is as long', () => {
    const fast = walk(straight.path as Point3[], 40);
    const [a, b] = [newFigure(), newFigure()];
    // In the middle of both, the same distance has been walked.
    figureAt(straight, straight.t1 / 2, 3, a);
    figureAt(fast, fast.t1 / 2, 3, b);
    expect(b.x).toBeCloseTo(a.x, 4);
    for (const k of [0, 1]) expect(b.feet[k]!.x).toBeCloseTo(a.feet[k]!.x, 3);
  });

  it('arms swing against the legs, the body turns a little, and the head stays level', () => {
    const f = newFigure();
    let agree = 0;
    let n = 0;
    const heads: number[] = [];
    const pitch: number[] = [];
    for (let t = 0.2; t < 0.5; t += FRAME) {
      figureAt(straight, t, 0, f);
      const legs = bone(f, 'footL').x - bone(f, 'footR').x;
      const arms = bone(f, 'handL').x - bone(f, 'handR').x;
      if (Math.abs(legs) > 0.25) {
        n++;
        if (legs * arms < 0) agree++;
      }
      heads.push(f.y + bone(f, 'head').y);
      pitch.push(turned(f, 'head').z);
    }
    expect(agree / n).toBeGreaterThan(0.9);
    // Up and down by a few centimetres, as people do.
    const range = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(range(heads)).toBeGreaterThan(0.015);
    expect(range(heads)).toBeLessThan(0.06);
    expect(range(pitch)).toBeLessThan(0.06);
  });

  it('puts the heel down first and leaves with the toes, which stay flat on the floor', () => {
    const f = newFigure();
    let [strikes, pushes] = [0, 0];
    for (let t = 0.2; t < 0.5; t += FRAME) {
      figureAt(straight, t, 0, f);
      for (const [k, side] of (['L', 'R'] as const).entries()) {
        if (!f.feet[k]!.down) continue;
        const roll = -turned(f, `foot${side}`).z;
        const toes = -turned(f, `toes${side}`).z;
        const ahead = bone(f, `foot${side}`).x > 0;
        if (roll < -0.1 && ahead) strikes++;
        if (roll > 0.3 && !ahead) pushes++;
        if (roll > 0) expect(Math.abs(toes)).toBeLessThan(0.02);
      }
    }
    expect(strikes).toBeGreaterThan(3);
    expect(pushes).toBeGreaterThan(5);
  });

  it('feet find the floor on a ramp as well', () => {
    const ramp = walk([
      [0, 0, 0],
      [3, 0, 0],
      [8, 0.5, 0],
      [12, 0.5, 0],
    ]);
    const height = (x: number) => Math.min(0.5, Math.max(0, (x - 3) / 10));
    const f = newFigure();
    let n = 0;
    for (let t = 0; t < ramp.t1; t += FRAME) {
      figureAt(ramp, t, 0, f);
      for (const q of f.feet) {
        if (!q.down) continue;
        n++;
        expect(f.y + q.y).toBeCloseTo(height(q.x), 1);
        expect(Math.abs(f.y + q.y - height(q.x))).toBeLessThan(0.02);
      }
    }
    expect(n).toBeGreaterThan(300);
  });
});

describe('turning', () => {
  it('goes slower round a corner, never back, and arrives when it was going to', () => {
    const way = { len: 10, bends: [{ s: 5, by: Math.PI / 2 }] };
    const pace = (s: number) => (slowed(way, s + 0.01) - slowed(way, s - 0.01)) / 0.02;
    expect(pace(5)).toBeLessThan(0.75);
    expect(pace(2)).toBeCloseTo(1, 1);
    for (let s = 0.02; s < 9.98; s += 0.02) {
      expect(pace(s)).toBeGreaterThan(0.5);
      // Never further from the timetable than the room that is kept free.
      expect(Math.abs(slowed(way, s) - s)).toBeLessThan(0.12);
    }
    expect(slowed(way, 0)).toBe(0);
    expect(slowed(way, 10)).toBe(10);
  });

  it('looks into the corner before the body turns, and nobody turns at once', () => {
    const f = newFigure();
    let [body, head, fastest] = [-1, -1, 0];
    let was: number | null = null;
    for (let t = 0; t < corner.t1; t += FRAME) {
      figureAt(corner, t, 1, f);
      const look = f.heading - turned(f, 'head').y;
      if (head < 0 && look > 0.5) head = t;
      if (body < 0 && f.heading > 0.5) body = t;
      if (was !== null) fastest = Math.max(fastest, Math.abs(f.heading - was) * 60);
      was = f.heading;
    }
    expect(head).toBeGreaterThan(0);
    expect((body - head) * SECONDS).toBeGreaterThan(0.15);
    // Radians a second.
    expect(fastest).toBeLessThan(4.5);
  });

  it('on the spot takes its time and moves the feet, the head first', () => {
    const turn = { kind: 'turn', at: [0, 0, 0], heading: 0, to: 2.8, t0: 0, t1: 0.082 } as const;
    const f = newFigure();
    let lifted = 0;
    const down = [true, true];
    let was = 0;
    for (let t = 0; t <= turn.t1; t += FRAME) {
      figureAt({ ...turn, at: [0, 0, 0] }, t, 0, f);
      expect(Math.abs(f.heading - was)).toBeLessThan(0.12);
      was = f.heading;
      f.feet.forEach((q, k) => {
        if (!q.down && down[k]) lifted++;
        down[k] = q.down;
      });
      if (f.heading > 0.2 && f.heading < 2) expect(turned(f, 'head').y).toBeLessThan(-0.2);
    }
    expect(lifted).toBeGreaterThanOrEqual(6);
    const turns = all.flat().filter((s) => s.kind === 'turn' && Math.abs(s.to - s.heading) > 1.2);
    expect(turns.length).toBeGreaterThan(5);
    for (const s of turns) expect((s.t1 - s.t0) * SECONDS).toBeGreaterThan(0.4);
  });
});

describe('from one thing to the next', () => {
  it('takes between a sixth and a third of a second, and begins exactly where the last one ended', () => {
    expect(BLEND_S).toBeGreaterThanOrEqual(0.15);
    expect(BLEND_S).toBeLessThanOrEqual(0.35);
    let seen = 0;
    const [a, b] = [newFigure(), newFigure()];
    all.forEach((steps, i) => {
      for (let n = 1; n < steps.length; n++) {
        const [prev, step] = [steps[n - 1]!, steps[n]!];
        if (Math.abs(prev.t1 - step.t0) > 1e-9) continue;
        figureAt(prev, prev.t1, i, a, { prev: steps[n - 2], next: step });
        figureAt(step, step.t0, i, b, { prev, next: steps[n + 1] });
        for (const name of ['head', 'chest', 'handL', 'handR', 'footL', 'footR'] as const)
          expect(bone(a, name).distanceTo(bone(b, name)), `${PEOPLE[i]!.id} ${name}`).toBeLessThan(0.035);
        seen++;
      }
    });
    expect(seen).toBeGreaterThan(40);
  });

  it('follows from the time alone: paused nobody moves, resumed nobody starts again', () => {
    const steps = all[0]!;
    const n = steps.findIndex((s) => s.kind === 'drive' && s.t1 - s.t0 > 0.3);
    const around = { prev: steps[n - 1], next: steps[n + 1] };
    const t = steps[n]!.t0 + 0.15;
    const [a, b, c] = [newFigure(), newFigure(), newFigure()];
    figureAt(steps[n]!, t, 0, a, around);
    // Others are drawn in between, and the same moment comes again and again.
    figureAt(rest('PACK', 20), 0.4, 9, newFigure());
    for (let i = 0; i < 5; i++) figureAt(steps[n]!, t, 0, b, around);
    expect(b).toEqual(a);
    figureAt(steps[n]!, t + FRAME, 0, c, around);
    expect(bone(c, 'footL').distanceTo(bone(a, 'footL'))).toBeLessThan(0.09);
  });
});

describe('looking after machines', () => {
  it('everybody who inspects something has it before them, within reach, and not in their way', () => {
    let n = 0;
    for (const p of PEOPLE)
      for (const task of p.round) {
        if (task.do !== 'INSPECT' || !(p.floorId in WALKS) || !/^F/.test(p.floorId)) continue;
        const a = anchorAt(p.floorId, task.spot);
        n++;
        expect(a.edge, `${p.floorId} ${task.spot}`).toBeGreaterThan(0.5);
        expect(a.edge, `${p.floorId} ${task.spot}`).toBeLessThan(1.6);
        expect(a.x).toBeGreaterThan(a.edge - 0.01);
        // Ahead, not behind or beside them.
        expect(Math.abs(Math.atan2(a.z, a.x))).toBeLessThan(1);
      }
    expect(n).toBeGreaterThan(25);
  });

  it('keeps hands and head out of the machine, and the eyes on it', () => {
    let seen = 0;
    PEOPLE.forEach((p, i) =>
      play(i, (f, step) => {
        if (step.kind !== 'rest' || step.do !== 'INSPECT') return;
        const a = anchorAt(p.floorId, step.spot);
        seen++;
        for (const name of ['handL', 'handR', 'head', 'shinL', 'shinR'] as const)
          expect(bone(f, name).x).toBeLessThan(a.edge - 0.02);
        expect(Math.abs(turned(f, 'head').y)).toBeLessThan(1.2);
      }),
    );
    expect(seen).toBeGreaterThan(2000);
  });
});

describe('carrying', () => {
  it('both hands are on the box from the moment it leaves the table until it is put down', () => {
    let held = 0;
    all.forEach((_, i) =>
      play(i, (f, step, t) => {
        if (!f.held) return;
        // Hands come over from what they did before.
        if ((t - step.t0) * SECONDS < BLEND_S) return;
        held++;
        for (const [name, side] of [
          ['handL', -1],
          ['handR', 1],
        ] as const) {
          const h = bone(f, name);
          const [dy, dz] = [h.y - f.box.y, side * (h.z - f.box.z) - BOX.width / 2];
          expect(Math.abs(dy)).toBeLessThan(0.12);
          expect(dz).toBeGreaterThan(-0.06);
          expect(dz).toBeLessThan(0.1);
          expect(Math.abs(h.x - f.box.x)).toBeLessThan(0.16);
        }
        // In front of the body, not in it.
        expect(f.box.x - BOX.depth / 2).toBeGreaterThan(0.1);
      }),
    );
    expect(held).toBeGreaterThan(1500);
  });

  it('never jumps between table and hands', () => {
    const f = newFigure();
    for (const what of ['PICK', 'PLACE'] as const) {
      const step = rest(what, 2.4, { box: what === 'PICK' ? 'x' : null });
      let was: THREE.Vector3 | null = null;
      for (let t = 0; t <= step.t1; t += FRAME) {
        figureAt(step, t, 0, f);
        if (was) expect(f.box.distanceTo(was)).toBeLessThan(0.02);
        was = f.box.clone();
      }
    }
  });
});

describe('packing', () => {
  it('moves one product and one carton about, never at a jump, and leaves the carton as it was', () => {
    const f = newFigure();
    for (const seconds of [17, 22, 27]) {
      const step = rest('PACK', seconds);
      figureAt(step, 0, 9, f);
      const carton = f.carton.clone();
      let [was, wasCarton, shown] = [f.bag.clone(), carton.clone(), f.bagShown];
      let [near, inside, aside, seen] = [0, 0, 0, 0];
      for (let t = 0; t < step.t1; t += FRAME) {
        figureAt(step, t, 9, f);
        // A product moves smoothly while it can be seen; it comes and goes only where nobody can tell.
        if (shown && f.bagShown) expect(f.bag.distanceTo(was)).toBeLessThan(0.04);
        expect(f.carton.distanceTo(wasCarton)).toBeLessThan(0.03);
        was = f.bag.clone();
        wasCarton = f.carton.clone();
        shown = f.bagShown;
        if (!f.bagShown) continue;
        seen++;
        if (f.bag.x < 0.45) near++;
        if (Math.abs(f.bag.z - f.carton.z) < CARTON.width / 2 && f.bag.y < f.carton.y) inside++;
        if (f.carton.z < -0.3) aside++;
        // Whatever is off the table is in a hand.
        const lies = f.bag.y < f.carton.y + 0.01;
        const hand = Math.min(...(['handL', 'handR'] as const).map((h) => bone(f, h).distanceTo(f.bag)));
        if (!lies) expect(hand).toBeLessThan(0.2);
      }
      // Looked at, packed and moved aside in every round.
      for (const n of [near, inside, aside]) expect(n).toBeGreaterThan(30);
      expect(seen).toBeGreaterThan(100);
      // Packed and gone with the carton; the next carton is where the first one was.
      expect(f.bagShown).toBe(false);
      expect(wasCarton.distanceTo(carton)).toBeLessThan(0.005);
    }
  });

  it('packs nothing while the machine makes nothing: no product, the carton stays, the hands are still', () => {
    const f = newFigure();
    const step = rest('PACK', 32);
    const hands: THREE.Vector3[] = [];
    const yaw: number[] = [];
    const supplied = () => false;
    for (let t = 0; t < step.t1; t += FRAME * 3) {
      figureAt(step, t, 9, f, { supplied });
      expect(f.bagShown).toBe(false);
      expect(Math.abs(f.carton.z)).toBeLessThan(1e-9);
      hands.push(bone(f, 'handR').clone());
      yaw.push(turned(f, 'head').y);
    }
    // Once there, the hands rest on the carton; the packer looks up now and then.
    const settled = hands.slice(hands.length / 4, (hands.length * 3) / 4);
    for (const h of settled) expect(h.distanceTo(settled[0]!)).toBeLessThan(0.03);
    expect(Math.max(...yaw) - Math.min(...yaw)).toBeGreaterThan(0.15);
  });

  it('decides each round as it begins, and goes from one to the next without a jump', () => {
    const f = newFigure();
    const step = rest('PACK', 47);
    const asked: number[] = [];
    // A machine that makes something in the first and third round only.
    const supplied = (_: unknown, round: number) => (asked.push(round), round !== 1);
    let was: THREE.Vector3[] | null = null;
    const shownIn = new Set<number>();
    for (let t = 0; t < step.t1; t += FRAME) {
      figureAt(step, t, 9, f, { supplied });
      const now = f.position.map((p) => p.clone());
      if (was) for (let k = 0; k < now.length; k++) expect(now[k]!.distanceTo(was[k]!)).toBeLessThan(0.05);
      was = now;
      if (f.bagShown) shownIn.add(Math.floor(((t - step.t0) * SECONDS) / 15.67));
    }
    expect(new Set(asked)).toEqual(new Set([0, 1, 2]));
    expect(shownIn.has(1)).toBe(false);
    expect(shownIn.has(0) && shownIn.has(2)).toBe(true);
  });
});

describe('standing about', () => {
  it('breathes, shifts its weight and looks around, differently from person to person', () => {
    const f = newFigure();
    const looks = [1, 2, 3].map((seed) => {
      const step = rest('IDLE', 20);
      const yaw: number[] = [];
      const hips: number[] = [];
      for (let t = 0; t < step.t1; t += FRAME * 6) {
        figureAt(step, t, seed, f);
        yaw.push(turned(f, 'head').y);
        hips.push(bone(f, 'pelvis').z);
      }
      expect(Math.max(...yaw) - Math.min(...yaw)).toBeGreaterThan(0.2);
      expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.03);
      expect(Math.max(...hips.map(Math.abs))).toBeLessThan(0.06);
      return yaw;
    });
    expect(looks[0]).not.toEqual(looks[1]);
    expect(looks[1]).not.toEqual(looks[2]);
  });

  it('glances are smooth, stay within bounds, and are always the same', () => {
    let was = glance(0, 4, 2);
    for (let s = 0; s < 60; s += 1 / 60) {
      const v = glance(s, 4, 2);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v - was)).toBeLessThan(0.12);
      expect(glance(s, 4, 2)).toBe(v);
      was = v;
    }
  });

  it('somebody who waits at a crossing stands with both feet down, and looks both ways', () => {
    const step: Drive = {
      ...straight,
      knots: [
        [0.02, 0],
        [0.22, 4],
        [0.72, 4],
        [1.12, 12.4],
      ],
      t1: 1.14,
    };
    const f = newFigure();
    let [left, right] = [0, 0];
    for (let t = 0.3; t < 0.66; t += FRAME) {
      figureAt(step, t, 2, f);
      expect(f.x).toBeCloseTo(4, 2);
      for (const q of f.feet) expect(q.down).toBe(true);
      const yaw = turned(f, 'head').y;
      left = Math.max(left, yaw);
      right = Math.min(right, yaw);
    }
    expect(left).toBeGreaterThan(0.35);
    expect(right).toBeLessThan(-0.35);
    expect(bone(f, 'pelvis').y).toBeGreaterThan(BODY.pelvis - 0.05);
  });
});
