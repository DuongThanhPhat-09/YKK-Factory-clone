// @vitest-environment jsdom
import { type Activity, type LiveState, PEOPLE, type PersonStep, PERSON_R } from '@twin/shared';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { AssetPlayer } from '../src/scene/people/asset';
import { figureGeometry, lookOf, newSkeleton } from '../src/scene/people/figure';
import { BODY, BONES, figureAt, newFigure, restOf, SECONDS } from '../src/scene/people/pose';
import { Runner } from '../src/sim/runner';

/** What everybody does in half an hour, as it is sent to the picture. */
const rounds = new Map<number, PersonStep[]>();
beforeAll(() => {
  let last: LiveState | null = null;
  const runner = new Runner((m) => {
    last = m.data;
  });
  const found = PEOPLE.map(() => new Map<number, PersonStep>());
  for (let i = 0; i < 30 * 32; i++) {
    runner.tick();
    last!.flow.people!.forEach((p, k) => p.steps.forEach((s) => found[k]!.set(s.t0, s)));
  }
  found.forEach((m, k) => {
    rounds.set(
      k,
      [...m.values()].sort((a, b) => a.t0 - b.t0),
    );
  });
}, 60_000);

/** A picture in minutes of the simulation, at 60 a second. */
const FRAME = 1 / 60 / SECONDS;
const index = (name: (typeof BONES)[number]) => BONES.indexOf(name);

describe('how people move', () => {
  it('a foot on the floor stays where it is until it is lifted, and nobody floats', () => {
    const f = newFigure();
    let seen = 0;
    for (const [i, steps] of rounds)
      for (const s of steps.filter((x) => x.kind === 'drive').slice(0, 3)) {
        let was: { x: number; z: number; down: boolean }[] | null = null;
        for (let t = s.t0; t < s.t1; t += FRAME) {
          figureAt(s, t, i, f);
          // Nobody floats: the lower foot is on the floor, or just leaving it.
          expect(Math.min(...f.feet.map((q) => q.y))).toBeLessThan(0.03);
          f.feet.forEach((q, k) => {
            expect(q.y).toBeGreaterThan(-0.005);
            const w = was?.[k];
            if (w?.down && q.down) {
              seen++;
              expect(Math.hypot(q.x - w.x, q.z - w.z), `${PEOPLE[i]!.id} slides`).toBeLessThan(0.004);
            }
          });
          was = f.feet.map((q) => ({ x: q.x, z: q.z, down: q.down }));
        }
      }
    expect(seen).toBeGreaterThan(5000);
  });

  it('nothing jumps from one picture to the next, also where one activity follows another', () => {
    const f = newFigure();
    const point = new THREE.Vector3();
    let worst = 0;
    let where = '';
    let spin = 0;
    let spun = '';
    const changes = new Set<string>();
    for (const [i, steps] of rounds) {
      let was: THREE.Vector3[] | null = null;
      let faced: THREE.Quaternion[] | null = null;
      const [from, to] = [steps[0]!.t0, Math.min(steps.at(-1)!.t1, steps[0]!.t0 + 12)];
      let prev: PersonStep | null = null;
      for (let t = from; t < to; t += FRAME) {
        const n = steps.findLastIndex((x) => x.t0 <= t + 1e-9);
        const step = steps[n]!;
        if (prev && prev !== step)
          changes.add(
            `${prev.kind === 'rest' ? prev.do : prev.kind}>${step.kind === 'rest' ? step.do : step.kind}`,
          );
        figureAt(step, t, i, f, { prev: steps[n - 1], next: steps[n + 1] });
        const [c, s] = [Math.cos(f.heading), Math.sin(f.heading)];
        const now = f.position.map((p) =>
          point.set(f.x + p.x * c - p.z * s, f.y + p.y, f.z + p.x * s + p.z * c).clone(),
        );
        if (was)
          now.forEach((p, k) => {
            const d = p.distanceTo(was![k]!);
            if (d > worst) {
              worst = d;
              where = `${PEOPLE[i]!.id} ${BONES[k]} ${step.kind === 'rest' ? step.do : step.kind} ${(t - step.t0).toFixed(3)}`;
            }
          });
        was = now;
        // Nor does a limb spin round its own length, which its ends do not show.
        const faces = f.rotation.map((q) => q.clone());
        if (faced)
          faces.forEach((q, k) => {
            const a = q.angleTo(faced![k]!);
            if (a > spin) {
              spin = a;
              spun = `${PEOPLE[i]!.id} ${BONES[k]} ${step.kind === 'rest' ? step.do : step.kind} ${(t - step.t0).toFixed(3)}`;
            }
          });
        faced = faces;
        prev = step;
      }
    }
    // Eight metres a second would be a thrown arm: 13 cm in one picture.
    expect(worst, where).toBeLessThan(0.09);
    expect(spin, spun).toBeLessThan(0.3);
    expect(changes.size).toBeGreaterThan(8);
  });

  it('limbs keep their length whatever is done', () => {
    const f = newFigure();
    for (const [i, steps] of rounds)
      for (const s of steps.slice(0, 14))
        for (const u of [0.1, 0.35, 0.5, 0.8]) {
          figureAt(s, s.t0 + (s.t1 - s.t0) * u, i, f);
          const far = (a: (typeof BONES)[number], b: (typeof BONES)[number]) =>
            f.position[index(a)]!.distanceTo(f.position[index(b)]!);
          for (const k of ['L', 'R'] as const) {
            expect(far(`thigh${k}`, `shin${k}`)).toBeCloseTo(BODY.thigh, 3);
            expect(far(`shin${k}`, `foot${k}`)).toBeLessThan(BODY.shin + 0.002);
            expect(far(`upperArm${k}`, `foreArm${k}`)).toBeCloseTo(BODY.upperArm, 3);
            expect(far(`foreArm${k}`, `hand${k}`)).toBeLessThan(BODY.foreArm + 0.002);
          }
          // Feet stay within what somebody takes up, hips between sitting and standing.
          const hip = f.position[index('pelvis')]!.y;
          expect(hip).toBeGreaterThan(0.4);
          expect(hip).toBeLessThan(BODY.pelvis + 0.03);
        }
  });

  it('the picture follows from the moment alone: paused it stands still, and it can be seen again', () => {
    const [a, b] = [newFigure(), newFigure()];
    const s = rounds.get(0)!.find((x) => x.kind === 'drive')!;
    const t = (s.t0 + s.t1) / 2;
    figureAt(s, t, 0, a);
    figureAt(s, s.t0, 0, b);
    figureAt(s, t, 0, b);
    expect(b).toEqual(a);
  });

  it('somebody who picks something up has it in their hands from then on, and not before', () => {
    const f = newFigure();
    let picked = 0;
    for (const [i, steps] of rounds)
      for (const s of steps) {
        if (s.kind !== 'rest' || (s.do !== 'PICK' && s.do !== 'PLACE')) continue;
        picked++;
        figureAt(s, s.t0 + 1e-6, i, f);
        expect(f.held).toBe(s.do === 'PLACE');
        figureAt(s, s.t1 - 1e-6, i, f);
        expect(f.held).toBe(s.do === 'PICK');
      }
    expect(picked).toBeGreaterThan(10);
  });
});

describe('how people are drawn', () => {
  it('of few triangles, fewer still from afar, the size of people', () => {
    for (let i = 0; i < PEOPLE.length; i++) {
      const tris = [true, false].map((near) => {
        const g = figureGeometry(lookOf(i), near);
        g.computeBoundingBox();
        const size = g.boundingBox!.getSize(new THREE.Vector3());
        expect(size.y).toBeGreaterThan(1.6);
        expect(size.y).toBeLessThan(1.95);
        expect(g.boundingBox!.min.y).toBeGreaterThan(-0.01);
        expect(g.boundingBox!.min.y).toBeLessThan(0.02);
        expect(size.z / 2).toBeLessThan(PERSON_R + 0.06);
        const n = (g.index?.count ?? g.attributes['position']!.count) / 3;
        g.dispose();
        return n;
      });
      expect(tris[0]).toBeLessThan(6000);
      expect(tris[1]).toBeLessThan(tris[0]! / 2);
    }
    const { bones } = newSkeleton();
    expect(bones).toHaveLength(BONES.length);
    expect(restOf('head')[1]).toBeGreaterThan(restOf('chest')[1]);
  });
});

describe('figures from a file', () => {
  const clip = (name: string, seconds: number) =>
    new THREE.AnimationClip(name, seconds, [
      new THREE.VectorKeyframeTrack('.position', [0, seconds], [0, 0, 0, name === 'walk' ? 1 : 0, 1, 0]),
    ]);
  const asset = {
    url: 'worker.glb',
    stride: 1.4,
    clips: { WALKING: 'walk', IDLE: 'stand' } as Partial<Record<Activity, string>>,
  };

  it('walk with the distance, not with the clock, and change over softly', () => {
    const root = new THREE.Object3D();
    const player = new AssetPlayer(root, [clip('walk', 1), clip('stand', 4)], asset);
    for (let i = 0; i < 60; i++) player.show('WALKING', i, 0.7, true, 1 / 30);
    // Half a stride is half of the animation.
    expect(root.position.x).toBeCloseTo(0.5, 2);
    for (let i = 0; i < 60; i++) player.show('WALKING', i * 10, 0.7, true, 1 / 30);
    expect(root.position.x).toBeCloseTo(0.5, 2);
    player.show('IDLE', 2, 0, false, 1 / 30);
    const between = root.position.x;
    expect(between).toBeGreaterThan(0.2);
    for (let i = 0; i < 90; i++) player.show('IDLE', 2, 0, false, 1 / 30);
    expect(root.position.x).toBeCloseTo(0, 2);
    // Something there is no animation for: standing.
    player.show('REST', 1, 0, false, 1 / 30);
    player.dispose();
  });

  it('says which animation is missing', () => {
    expect(() => new AssetPlayer(new THREE.Object3D(), [clip('walk', 1)], asset)).toThrow(/stand/);
  });
});
