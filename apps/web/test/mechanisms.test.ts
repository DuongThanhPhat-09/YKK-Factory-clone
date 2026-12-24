// @vitest-environment jsdom
import { MACHINES } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Drive, followJob, newDrive } from '../src/scene/machines/drive';
import { DYE } from '../src/scene/machines/dyeing';
import { machineModel, type ModelType, portsOf, variantOf } from '../src/scene/machines/index';
import { machineCycles, poseMotion, stepOf, webScroll } from '../src/scene/machines/MachineBatch';
import { feedStep, type KeyPose, keyPose, PRESS, pressStroke } from '../src/scene/machines/motion';
import { LABEL, SORT } from '../src/scene/machines/packing';
import { ASSEMBLY, HOIST, hoistRound, INSPECT, PLACES, STRIP } from '../src/scene/machines/slider';
import type { KeyedMotion, MachineModel, MovingPart, TurnMotion } from '../src/scene/machines/types';
import { WEB_SPEED } from '../src/scene/materials/surfaces';
import { useLive } from '../src/store/live';

const modelOf = (type: string, variant = '') => machineModel(type as ModelType, variant, 1);
type Keyed = MovingPart & { motion: KeyedMotion };
const keyedParts = (m: MachineModel) => m.moving.filter((p): p is Keyed => p.motion.kind === 'keys');
const turningParts = (m: MachineModel) =>
  m.moving.filter((p): p is MovingPart & { motion: TurnMotion } => p.motion.kind === 'turn');
const at = (part: Keyed, p: number): KeyPose =>
  keyPose(part.motion.keys, p, { at: [0, 0, 0], angle: 0, show: true });
const PHASES = Array.from({ length: 401 }, (_, i) => i / 400);
const pitchOf = (f: { path: [number, number, number][]; count: number }) =>
  f.path
    .slice(1)
    .reduce((n, p, i) => n + new THREE.Vector3(...p).distanceTo(new THREE.Vector3(...f.path[i]!)), 0) /
  f.count;
/** Turns of a shaft of radius `r`, as distance at its surface. */
const travel = (turns: number, r: number) => Math.abs(turns) * 2 * Math.PI * r;
const kinds = [
  ...new Map(
    MACHINES.filter((m) => m.type !== 'asrs').map((m) => [`${m.type}:${variantOf(m)}`, m] as const),
  ).values(),
];

describe('conveyors move with what they carry', () => {
  it('a machine with stepped goods on a belt moves the belt in the same steps', () => {
    for (const def of kinds) {
      const model = modelOf(def.type, variantOf(def));
      const hasBelt = model.fixed.some((p) => p.surface === 'belt');
      if (!hasBelt || !model.flows.some((f) => f.stepped)) continue;
      expect(model.belt, def.id).toBeGreaterThan(0);
      expect(
        model.flows.some((f) => f.stepped && Math.abs(pitchOf(f) - model.belt!) < 1e-6),
        `${def.id}: the belt moves one place of the goods on it`,
      ).toBe(true);
    }
  });

  it('the belt is drawn as far on as the goods, at any moment of the cycle', () => {
    for (const [cycle, step] of [
      [3.1, 0.6],
      [3.8, 0.6],
      [12.95, 0.9],
    ] as const)
      expect(webScroll(0, cycle, step, WEB_SPEED.belt) * WEB_SPEED.belt).toBeCloseTo(
        (Math.floor(cycle) + stepOf(cycle)) * step,
        9,
      );
    // A machine with its own window moves both in that window.
    expect(stepOf(2.42, SORT.feed)).toBe(0);
    expect(stepOf(2.999999, SORT.feed)).toBeCloseTo(1, 6);
    expect(webScroll(0, 2.3, 1.35, WEB_SPEED.belt, SORT.feed)).toBe(
      webScroll(0, 2.0, 1.35, WEB_SPEED.belt, SORT.feed),
    );
  });
});

describe('dyeing vessel', () => {
  it('is open at the door: nothing solid in the way of the beam', () => {
    const solids = modelOf('dyeing').fixed.map((p) => new THREE.Mesh(p.geometry));
    for (const [dy, dz] of [
      [0, 0],
      [0.4, 0],
      [0, 0.4],
      [0, -0.4],
      [0.2, 0.3],
    ] as const) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(DYE.front + 0.12, DYE.y + dy, DYE.z + dz),
        new THREE.Vector3(-1, 0, 0),
      );
      const hit = ray.intersectObjects(solids)[0]!;
      expect(hit.point.x, `${dy},${dz}`).toBeLessThan(DYE.back + 0.15);
    }
  });
});

describe('forming press: strip in, blanks and scrap out', () => {
  const model = modelOf('formingPress');

  it('coil and straightener rolls turn exactly as far as the strip moves', () => {
    const [coil, top, bottom] = turningParts(model).map((p) => p.motion.turns);
    expect(travel(coil!, STRIP.coil)).toBeCloseTo(STRIP.pitch, 9);
    expect(travel(top!, STRIP.roll)).toBeCloseTo(STRIP.pitch, 9);
    expect(travel(bottom!, STRIP.roll)).toBeCloseTo(STRIP.pitch, 9);
    // Above and below the strip they turn against each other.
    expect(Math.sign(top!)).toBe(-Math.sign(bottom!));
  });

  it('the strip moves one place per stroke, only while the ram is up', () => {
    const holes = model.flows.at(-1)!;
    expect(pitchOf(holes)).toBeCloseTo(STRIP.pitch, 9);
    for (const p of PHASES) if (stepOf(p, model.feed) > 0) expect(pressStroke(p)).toBe(0);
  });
});

describe('surface line: the hoist', () => {
  const { hook, carriers } = hoistRound();
  const rise = HOIST.up - HOIST.down;
  const pose = (keys: typeof hook, p: number) => keyPose(keys, p, { at: [0, 0, 0], angle: 0, show: true });

  it('a carrier only leaves its place hanging from the hook', () => {
    for (let i = 0; i <= 4000; i++) {
      const p = i / 4000;
      const h = pose(hook, p);
      for (const keys of carriers) {
        const c = pose(keys, p);
        if (c.at[1] < 1e-9) continue;
        expect(c.at[0]).toBeCloseTo(h.at[0], 9);
        expect(c.at[1]).toBeCloseTo(h.at[1], 9);
      }
    }
  });

  it('travels only at full height, so it never runs into a tank', () => {
    for (let i = 1; i <= 4000; i++) {
      const [a, b] = [pose(hook, (i - 1) / 4000).at, pose(hook, i / 4000).at];
      const [x0, y0] = a;
      // (the step in which it arrives is partly travel, partly the start of the way down)
      if (Math.abs(b[0] - x0) > 1e-9) expect(y0).toBeGreaterThan(rise - 0.002);
    }
  });

  it('never sets a carrier down where another one stands', () => {
    for (const p of PHASES) {
      const down = carriers.map((k) => pose(k, p).at).filter((v) => v[1] < 0.3);
      const xs = down.map((v) => v[0]).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(0.7);
    }
  });

  it('moves every carrier on by one place in a round, and brings the last one back to the first', () => {
    carriers.forEach((keys, i) => {
      expect(pose(keys, 0).at).toEqual([PLACES[i], 0, 0]);
      expect(pose(keys, 1).at).toEqual([PLACES[(i + 1) % 4], 0, 0]);
      // Six-sided: it stands the way the next one does when it takes over.
      const sixths = pose(keys, 1).angle / (Math.PI / 3);
      expect(Math.abs(sixths - Math.round(sixths))).toBeLessThan(1e-9);
    });
  });

  it('carriers turn only while they stand in their place', () => {
    for (const keys of carriers)
      for (let i = 1; i <= 2000; i++) {
        const [a, b] = [pose(keys, (i - 1) / 2000), pose(keys, i / 2000)];
        if (Math.abs(b.angle - a.angle) < 1e-9) continue;
        expect(a.at[1]).toBeLessThan(1e-9);
        expect(PLACES.some((x) => Math.abs(x - a.at[0]) < 1e-6)).toBe(true);
      }
  });

  it('a round takes several jobs, and goes on from one to the next', () => {
    const model = modelOf('surfaceLine');
    const part = keyedParts(model).find((k) => k.motion.period === HOIST.period)!;
    const [a, b, c] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
    poseMotion(a, part.at[0]!, part.motion, 0, 0, machineCycles({ jobs: 0, work: 0.9999999 }, model));
    poseMotion(b, part.at[0]!, part.motion, 0, 0, machineCycles({ jobs: 1, work: 0 }, model));
    a.elements.forEach((v, i) => expect(v).toBeCloseTo(b.elements[i]!, 5));
    poseMotion(c, part.at[0]!, part.motion, 0, 0, machineCycles({ jobs: HOIST.period + 1, work: 0 }, model));
    expect(c.equals(b)).toBe(true);
  });
});

describe('slider assembly', () => {
  const model = modelOf('rotaryAssembly');
  const keyed = keyedParts(model);
  const feeds = keyed.filter((k) => k.material && at(k, 0).at[1] === ASSEMBLY.stroke);
  const arm = keyed.find((k) => !k.material)!;
  const carried = keyed.find((k) => k.material && k.at[0]![0] === ASSEMBLY.arm[0])!;

  it('three feeders set parts in: pushed down by the head over them, exactly with its stroke', () => {
    expect(feeds).toHaveLength(3);
    for (const f of feeds)
      for (const p of PHASES.filter((p) => p <= PRESS.lift))
        expect(at(f, p).at[1]).toBeCloseTo(ASSEMBLY.stroke * (1 - pressStroke(p)), 9);
  });

  it('parts in the nests turn with the dial', () => {
    const dial = model.moving.find((m) => m.motion.kind === 'dial')!;
    const [a, b] = [new THREE.Matrix4(), new THREE.Matrix4()];
    for (const p of [0.5, 0.8, 0.9, 0.97]) {
      poseMotion(a, [0, 0, 0], dial.motion, 0, 0, p);
      const riders = keyed.filter((k) => k.material && at(k, p).angle > 0 && k !== carried);
      for (const r of riders) {
        poseMotion(b, [0, 0, 0], { ...r.motion }, 0, 0, p);
        a.elements.forEach((v, i) => expect(b.elements[i]!).toBeCloseTo(v, 9));
      }
      if (p > PRESS.feed) expect(riders.length).toBe(4);
    }
  });

  it('the dial only turns while the heads are up and the arm is clear of it', () => {
    for (const p of PHASES.filter((p) => feedStep(p) > 0)) {
      expect(pressStroke(p)).toBe(0);
      expect(at(arm, p).at[1]).toBeGreaterThan(0.1);
    }
  });

  it('the arm carries the finished part: both move as one from the grip until it is let go', () => {
    for (const p of PHASES.filter((p) => p >= ASSEMBLY.pick.down && p <= ASSEMBLY.pick.drop)) {
      const [a, c] = [at(arm, p), at(carried, p)];
      a.at.forEach((v, i) => expect(c.at[i]!).toBeCloseTo(v, 9));
      expect(c.angle).toBeCloseTo(a.angle, 9);
    }
  });

  it('sets it down on the belt, which hands it to the row of finished parts', () => {
    const row = model.flows.at(-1)!;
    const end = at(carried, 1);
    // Turn the part about the arm, then move it: that is where the first of the row stands.
    const box = new THREE.Box3();
    for (const part of carried.parts) {
      part.geometry.computeBoundingBox();
      box.union(part.geometry.boundingBox!);
    }
    const here = new THREE.Matrix4()
      .makeRotationY(end.angle)
      .setPosition(
        carried.at[0]![0] + end.at[0],
        carried.at[0]![1] + end.at[1],
        carried.at[0]![2] + end.at[2],
      );
    const c = new THREE.Vector3();
    const geometry = carried.parts[0]!.geometry.clone().applyMatrix4(here);
    geometry.computeBoundingBox();
    geometry.boundingBox!.getCenter(c);
    const first = new THREE.Box3();
    for (const part of row.parts) {
      part.geometry.computeBoundingBox();
      first.union(part.geometry.boundingBox!);
    }
    const f = first.getCenter(new THREE.Vector3()).add(new THREE.Vector3(...row.path[0]!));
    expect(c.distanceTo(f)).toBeLessThan(1e-3);
  });
});

describe('slider inspection', () => {
  const model = modelOf('inspection', 'SLD');

  it('pushes a slider off the glass while the dial stands still', () => {
    const dial = model.moving.find((m) => m.motion.kind === 'dial')!;
    expect(dial.motion.kind === 'dial' && dial.motion.steps).toBe(INSPECT.places);
    const pusher = keyedParts(model).find((k) => !k.material && k.motion.keys.length > 2)!;
    for (const p of PHASES) if (Math.hypot(...at(pusher, p).at) > 1e-9) expect(feedStep(p)).toBe(0);
    expect(Math.max(...PHASES.map((p) => Math.hypot(...at(pusher, p).at)))).toBeCloseTo(INSPECT.push, 2);
  });

  it('a pushed slider goes with the pusher, then down, never back up', () => {
    const gone = keyedParts(model).find((k) => k.material && k.motion.keys.some((f) => f.show === false))!;
    let y = Infinity;
    for (const p of PHASES) {
      const q = at(gone, p);
      if (!q.show) break;
      expect(q.at[1]).toBeLessThanOrEqual(y + 1e-9);
      y = q.at[1];
    }
    expect(y).toBeLessThan(0);
  });
});

describe('sorting', () => {
  for (const variant of ['SLD', 'PCK']) {
    const model = modelOf('sorter', variant);
    // Bags are inspected as well: some of the places then depend on what was rejected. All of them are looked at here.
    const pushers = keyedParts(model).filter((k) => !k.material && !k.gate?.bad);
    const goods = keyedParts(model).filter((k) => k.material);
    const dropped = goods.find((k) => at(k, 0).at[1] > 0.1)!;
    const pushed = goods.filter((k) => !at(k, 1).show && !k.gate?.bad);
    const riding = goods.filter((k) => k !== dropped && at(k, 1).show);
    const [pusher] = pushers;

    it(`${variant}: pushers are only out while the belt stands still`, () => {
      for (const p of PHASES)
        if (at(pusher!, p).at[2] > 1e-9) {
          expect(stepOf(p, model.feed)).toBe(0);
          expect(at(pusher!, p).at[2]).toBeLessThanOrEqual(SORT.stroke + 1e-9);
        }
    });

    it(`${variant}: every item stops in front of a pusher, or where the next cycle picks it up`, () => {
      const stops = [...riding, ...pushed].flatMap((k) => k.at).map((v) => v[0]);
      for (const part of [dropped, ...riding])
        for (const p of part.at) {
          const x = p[0] + at(part, 1).at[0];
          expect(
            stops.some((s) => Math.abs(s - x) < 1e-9),
            `${x}`,
          ).toBe(true);
        }
      // As many go in as go out.
      const places = pushed.flatMap((k) => k.at);
      expect(dropped.at).toHaveLength(places.length);
      places.forEach((v, i) => expect(v[0]).toBeCloseTo(SORT.bins[i]!, 9));
      expect(pushers.flatMap((k) => k.at)).toHaveLength(places.length);
      expect(model.belt).toBe(SORT.step);
    });

    it(`${variant}: an item is pushed off by the pusher, and disappears only inside the bin`, () => {
      for (const p of PHASES.filter((p) => p <= SORT.push[1]))
        expect(at(pushed[0]!, p).at[2]).toBeCloseTo(at(pusher!, p).at[2], 9);
      const last = PHASES.filter((p) => at(pushed[0]!, p).show).at(-1)!;
      const end = at(pushed[0]!, last);
      // Below the rim (0.57 m) and past the front wall of the bin.
      expect(pushed[0]!.at[0]![1] + end.at[1]).toBeLessThan(0.55);
      expect(pushed[0]!.at[0]![2] + end.at[2]).toBeGreaterThan(0.6);
    });
  }
});

describe('finishing and labelling', () => {
  it('finishing: the reel lets out what the belt takes away', () => {
    const model = modelOf('finishing');
    expect(model.step).toBe(model.belt);
    expect(travel(turningParts(model)[0]!.motion.turns, 0.3)).toBeCloseTo(model.step!, 9);
  });

  it.each(['finishing', 'labeler'])('%s: what the head sets down comes with its stroke', (type) => {
    const model = modelOf(type);
    const head = model.moving.filter((m) => m.motion.kind === 'press').at(-1)!;
    const stroke = head.motion.kind === 'press' ? Math.abs(head.motion.stroke) : 0;
    const part = keyedParts(model).find((k) => k.material)!;
    for (const p of PHASES.filter((p) => p <= PRESS.lift))
      expect(at(part, p).at[1]).toBeCloseTo(-stroke * pressStroke(p), 9);
    // Then it goes on with the belt.
    for (const p of PHASES.filter((p) => p >= PRESS.feed))
      expect(at(part, p).at[0]).toBeCloseTo(feedStep(p) * model.belt!, 9);
  });

  it('labelling: both reels move one label of web per carton, winding the same way round as it runs', () => {
    const model = modelOf('labeler');
    const [off, on] = turningParts(model).map((p) => p.motion.turns);
    expect(travel(off!, 0.22)).toBeCloseTo(LABEL.web, 9);
    expect(travel(on!, 0.12)).toBeCloseTo(LABEL.web, 9);
    expect(Math.sign(off!)).toBe(-Math.sign(on!));
    expect(model.step).toBe(LABEL.web);
  });
});

describe('ports of the upgraded machines', () => {
  it('every machine that makes or moves goods says where they come in and go out', () => {
    const own = kinds.filter((d) => modelOf(d.type, variantOf(d)).ports);
    expect(own).toHaveLength(kinds.length);
    for (const d of own) expect(portsOf(modelOf(d.type, variantOf(d))).process).toHaveLength(3);
  });
});

describe('stopping, on a live job', () => {
  const ID = 'SLD-ASSY-01';
  const model = modelOf('rotaryAssembly');
  let now = 0;
  let d: Drive;
  const set = (progress: number, o: { status?: string; running?: boolean; speed?: number } = {}) =>
    useLive.setState({
      connection: 'open',
      live: {
        running: o.running ?? true,
        speed: o.speed ?? 1,
        machines: { [ID]: { status: o.status ?? 'RUNNING' } },
        flow: { machines: { [ID]: { state: 'PROCESSING', job: { id: 'J', progress } } } },
      } as never,
    });
  const run = (seconds: number, fps = 60) => {
    for (let i = 0; i < seconds * fps; i++) followJob(d, ID, 1 / fps, (now += 1000 / fps));
  };
  /** Every pose that follows the job. */
  const snapshot = () => {
    const m = new THREE.Matrix4();
    return model.moving
      .filter((p) => ['keys', 'press', 'dial', 'turn'].includes(p.motion.kind))
      .flatMap((p) =>
        p.at.map((v) => {
          poseMotion(m, v, p.motion, 0, 0, machineCycles(d, model));
          return m.toArray();
        }),
      );
  };
  beforeEach(() => {
    now = 0;
    d = newDrive();
    set(0.2);
    run(0.1);
  });

  it.each([
    ['a fault', { status: 'FAULT' }],
    ['maintenance', { status: 'MAINTENANCE' }],
    ['a pause of the simulation', { running: false }],
  ])('every mechanism holds still through %s, and goes on from there', (_, o) => {
    set(0.33);
    run(0.2);
    set(0.33, o);
    const held = snapshot();
    run(6);
    expect(snapshot()).toEqual(held);
    set(0.4);
    run(2);
    expect(d.work).toBeCloseTo(0.4, 9);
    expect(snapshot()).not.toEqual(held);
  });

  it('ends in the same pose at any frame rate and simulation speed', () => {
    const ends = [
      [60, 1],
      [17, 1],
      [60, 5],
      [17, 5],
    ].map(([fps, speed]) => {
      now = 0;
      d = newDrive();
      set(0.2, { speed: speed! });
      run(0.1, fps);
      for (const p of [0.31, 0.47, 0.56]) {
        set(p, { speed: speed! });
        run(1.2, fps);
      }
      return snapshot();
    });
    for (const e of ends) expect(e).toEqual(ends[0]);
  });
});
