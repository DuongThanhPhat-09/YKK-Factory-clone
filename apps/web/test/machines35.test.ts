// @vitest-environment jsdom
import { machineById, MACHINES } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { partView } from '../src/scene/camera/views';
import { DYE } from '../src/scene/machines/dyeing';
import { type Drive, followJob, newDrive } from '../src/scene/machines/drive';
import { METAL_FEED, MOLD_STEP } from '../src/scene/machines/fasteners';
import { drawnFar, FAR, firstFar } from '../src/scene/machines/lod';
import { machineModel, type ModelType, portsOf, variantOf } from '../src/scene/machines/index';
import { machineCycles, poseMotion, webScroll } from '../src/scene/machines/MachineBatch';
import { feedStep, type KeyPose, keyPose, phaseOf, PRESS, turnAngle } from '../src/scene/machines/motion';
import { FLAP_OPEN, SEAL } from '../src/scene/machines/packing';
import type { KeyedMotion, MachineModel, MovingPart, TurnMotion } from '../src/scene/machines/types';
import { WEB_SPEED } from '../src/scene/materials/surfaces';
import { useLive } from '../src/store/live';
import { useUi } from '../src/store/ui';

/** Every model that stands on a floor, once per look. */
const kinds = [
  ...new Map(
    MACHINES.filter((m) => m.type !== 'asrs').map((m) => [`${m.type}:${variantOf(m)}`, m] as const),
  ).values(),
];
const modelOf = (type: string, variant = '', lod: 0 | 1 = 1) => machineModel(type as ModelType, variant, lod);
const boundsOf = (model: MachineModel) => {
  const box = new THREE.Box3();
  for (const p of model.fixed) box.union(p.geometry.boundingBox!);
  return box;
};
const keyedParts = (model: MachineModel) =>
  model.moving.filter((p): p is MovingPart & { motion: KeyedMotion } => p.motion.kind === 'keys');
const turningParts = (model: MachineModel) =>
  model.moving.filter((p): p is MovingPart & { motion: TurnMotion } => p.motion.kind === 'turn');
const pose = (): KeyPose => ({ at: [0, 0, 0], angle: 0, show: true });
const PHASES = Array.from({ length: 201 }, (_, i) => i / 200);

describe('material ports', () => {
  it('every machine has an input, a place where it works and an output, on the machine itself', () => {
    for (const def of kinds) {
      const model = modelOf(def.type, variantOf(def));
      const ports = portsOf(model);
      const box = boundsOf(model).expandByScalar(0.6);
      for (const at of [ports.input.at, ports.process, ports.output.at])
        expect(box.containsPoint(new THREE.Vector3(...at)), `${def.id} ${at.join(',')}`).toBe(true);
      expect(
        new THREE.Vector3(...ports.input.at).distanceTo(new THREE.Vector3(...ports.output.at)),
      ).toBeGreaterThan(0.5);
      expect(Math.hypot(...ports.input.dir)).toBeGreaterThan(0);
      expect(Math.hypot(...ports.output.dir)).toBeGreaterThan(0);
    }
  });

  it('the dyeing machine takes tape in on one lane of its loading table and gives it out on another', () => {
    const { ports } = modelOf('dyeing');
    expect(ports!.input.at).toEqual([DYE.outside, DYE.y, DYE.lanes[0]]);
    expect(ports!.output.at).toEqual([DYE.outside, DYE.y, DYE.lanes[2]]);
    expect(ports!.process).toEqual([DYE.front + 0.1, DYE.y, DYE.z]);
  });
});

describe('keyed mechanisms', () => {
  it('stay between the poses they are given: no overshoot of a stroke or a swing', () => {
    const out = pose();
    for (const def of kinds)
      for (const part of keyedParts(modelOf(def.type, variantOf(def)))) {
        const { keys } = part.motion;
        const angles = keys.map((k) => k.angle ?? 0);
        for (let a = 0; a < 3; a++) {
          const v = keys.map((k) => k.at?.[a] ?? 0);
          for (const p of PHASES) {
            keyPose(keys, p, out);
            expect(out.at[a]).toBeGreaterThanOrEqual(Math.min(...v) - 1e-9);
            expect(out.at[a]).toBeLessThanOrEqual(Math.max(...v) + 1e-9);
            expect(out.angle).toBeGreaterThanOrEqual(Math.min(...angles) - 1e-9);
            expect(out.angle).toBeLessThanOrEqual(Math.max(...angles) + 1e-9);
          }
        }
      }
  });

  it('end each cycle where the next begins, so nothing jumps from one cycle or job to the next', () => {
    const [a, b] = [pose(), pose()];
    for (const def of kinds) {
      const model = modelOf(def.type, variantOf(def));
      /** Steps of the conveyors: a part carried on one is replaced by the next at the end of a cycle. */
      const pitches = model.flows
        .filter((f) => f.stepped)
        .map(
          (f) => new THREE.Vector3(...f.path.at(-1)!).distanceTo(new THREE.Vector3(...f.path[0]!)) / f.count,
        );
      for (const part of keyedParts(model)) {
        // Material may come and go between jobs; machinery may not.
        if (part.material) continue;
        keyPose(part.motion.keys, 0, a);
        keyPose(part.motion.keys, 1, b);
        const jump = Math.hypot(...b.at.map((v, i) => v - a.at[i]!));
        if (jump > 1e-9) {
          // ...or handed over: another one starts where this one ends, or it ends where material goes out.
          const end = new THREE.Vector3(...b.at).add(new THREE.Vector3(...part.at[0]!));
          const next = keyedParts(model)
            .filter((o) => o !== part)
            .map((o) =>
              new THREE.Vector3(...(o.motion.keys[0]!.at ?? [0, 0, 0])).add(new THREE.Vector3(...o.at[0]!)),
            );
          const taken = [...next, new THREE.Vector3(...portsOf(model).output.at)].some(
            (v) => v.distanceTo(end) < 1e-9,
          );
          expect(taken || pitches.some((p) => Math.abs(p - jump) < 1e-9), def.id).toBe(true);
        } else expect(b.angle, def.id).toBeCloseTo(a.angle, 9);
      }
    }
  });

  it('move continuously within the cycle', () => {
    const [a, b] = [pose(), pose()];
    for (const def of kinds)
      for (const part of keyedParts(modelOf(def.type, variantOf(def)))) {
        // In a 2000th of a cycle. A sequence over several cycles goes through as many of them in one step.
        const cycles = part.motion.period ?? 1;
        for (let i = 1; i <= 2000; i++) {
          keyPose(part.motion.keys, (i - 1) / 2000, a);
          keyPose(part.motion.keys, i / 2000, b);
          if (!a.show || !b.show) continue;
          // No jumps: at most 3.6 cm or 0.05 rad, even on the fastest strokes.
          expect(Math.hypot(...b.at.map((v, k) => v - a.at[k]!))).toBeLessThan(0.036 * cycles);
          expect(Math.abs(b.angle - a.angle)).toBeLessThan(0.05 * cycles);
        }
      }
  });
});

describe('dyeing: woven tape in, dyed tape out', () => {
  const model = modelOf('dyeing');
  const [lid, trolley, head] = keyedParts(model).filter((p) => !p.material);
  const [greige, dyed] = keyedParts(model).filter((p) => p.material);
  const at = (part: typeof lid, p: number) => keyPose(part!.motion.keys, p, pose());

  it('loads, shuts, runs, opens and unloads in that order', () => {
    const t = DYE.at;
    const order = [t.cross, t.push, t.shut, t.run, t.lift, t.pull, t.out].flat();
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1]!);
  });

  it('carries the beam on the trolley: it never moves across on its own', () => {
    for (let i = 0; i <= 1000; i++) {
      const p = i / 1000;
      const beam = at(greige, p).show ? at(greige, p) : at(dyed, p);
      const [base, rails] = [at(trolley, p), at(head, p)];
      // Frame and head are one machine.
      expect(base.at[2]).toBeCloseTo(rails.at[2], 9);
      const off = beam.at[2] - rails.at[2];
      // Off its stand, the beam is on the rails, and moves and lifts with them.
      if (beam.at[1] > 1e-9) {
        expect(off).toBeCloseTo(0, 9);
        expect(beam.at[1]).toBeCloseTo(rails.at[1], 9);
      }
      // The trolley only leaves a beam behind on the outgoing stand, and passes below it.
      if (Math.abs(off) > 1e-9) {
        expect(beam.at[2]).toBeCloseTo(DYE.lanes[2] - DYE.z, 9);
        expect(rails.at[1]).toBeLessThanOrEqual(DYE.under + 1e-9 + (p > DYE.at.back[1] ? -DYE.under : 0));
      }
    }
  });

  it('only moves a beam through the door while the lid is fully open', () => {
    for (const p of PHASES) {
      const moving = (p > DYE.at.push[0] && p < DYE.at.push[1]) || (p > DYE.at.pull[0] && p < DYE.at.pull[1]);
      if (moving) expect(at(lid, p).angle).toBeCloseTo(DYE.open, 9);
    }
  });

  it('keeps the lid shut for the whole run, and the beam inside it', () => {
    for (const p of PHASES.filter((p) => p >= DYE.at.shut[1] && p <= DYE.at.lift[0])) {
      expect(at(lid, p).angle).toBe(0);
      const inside = at(greige, p).show ? at(greige, p) : at(dyed, p);
      expect(inside.show).toBe(true);
      expect(inside.at).toEqual([0, 0, 0]);
    }
  });

  it('brings every beam out of the shut store, and takes it away into the shut box', () => {
    for (const p of PHASES) {
      const [g, d] = [at(greige, p), at(dyed, p)];
      // The next one is in the machine from the start of the job until it has been dyed.
      expect(g.show).toBe(p < DYE.swap[1]);
      // The one before is gone once the box is shut; the dyed one is there from within the shut vessel on.
      expect(d.show).toBe(p < DYE.swap[0] || p >= DYE.swap[1]);
    }
    const [a, b] = DYE.swap;
    expect(a).toBeGreaterThan(Math.max(DYE.at.shut[1], DYE.at.cover[1]));
    expect(b).toBeLessThan(DYE.at.lift[0]);
    expect(at(lid, a).angle).toBe(0);
    expect(DYE.y + at(dyed, a - 1e-6).at[1]).toBeCloseTo(DYE.boxY, 2);
    // Where the dyed beam stands at the end of a job is where it is taken from in the next.
    expect(at(dyed, 1).at).toEqual(at(dyed, 0).at);
  });

  it('is material, and stays in the machine between two jobs', () => {
    expect(greige!.material).toBe(true);
    expect(dyed!.material).toBe(true);
    expect(dyed!.tint).toBe(true);
    expect(lid!.material).toBeFalsy();
    expect(at(dyed, 0).show && at(dyed, 1).show).toBe(true);
  });

  it('circulates only while the lid is shut', () => {
    for (const part of turningParts(model)) {
      expect(part.motion.from).toBeGreaterThanOrEqual(DYE.at.shut[1]);
      expect(part.motion.to).toBeLessThanOrEqual(DYE.at.lift[0]);
      const still = turnAngle(0.1, part.motion.turns, part.motion.from, part.motion.to);
      expect(turnAngle(0.12, part.motion.turns, part.motion.from, part.motion.to)).toBe(still);
      // Whole turns by the end of the run: it stops where it started.
      const end = turnAngle(0.9, part.motion.turns, part.motion.from, part.motion.to);
      expect(Math.cos(end)).toBeCloseTo(1, 9);
    }
  });
});

describe('stepped feeds: rollers turn exactly as far as the material moves', () => {
  /** Surface travel of a roller of radius `r` over one cycle. */
  const travel = (part: MovingPart & { motion: TurnMotion }, r: number) =>
    Math.abs(part.motion.turns) * 2 * Math.PI * r;

  it('metal element machine: take-up and top roller carry one step of chain, the straightener one of wire', () => {
    const model = modelOf('metalElement');
    expect(model.step).toBe(METAL_FEED.step);
    const [decoiler, takeUp, top, infeed, straightener] = turningParts(model);
    expect(travel(decoiler!, 0.44)).toBeCloseTo(METAL_FEED.wire, 9);
    expect(travel(takeUp!, 0.2)).toBeCloseTo(METAL_FEED.step, 9);
    expect(travel(top!, 0.09)).toBeCloseTo(METAL_FEED.step, 9);
    expect(travel(infeed!, 0.055)).toBeCloseTo(METAL_FEED.step, 9);
    expect(travel(straightener!, 0.055)).toBeCloseTo(METAL_FEED.wire, 9);
    for (const p of turningParts(model)) expect([p.motion.from, p.motion.to]).toEqual([PRESS.feed, 1]);
  });

  it('feed only turns while the tools are clear, never while the press is down', () => {
    for (const type of ['metalElement', 'molding'] as const)
      for (const part of turningParts(modelOf(type))) {
        if (part.motion.from !== PRESS.feed) continue;
        const a0 = turnAngle(5 + PRESS.start, part.motion.turns, part.motion.from, part.motion.to);
        for (const p of [PRESS.bottom, PRESS.lift, PRESS.top])
          expect(turnAngle(5 + p, part.motion.turns, part.motion.from, part.motion.to)).toBeCloseTo(a0, 12);
      }
  });

  it('molding machine lets out one step of tape per shot', () => {
    const model = modelOf('molding');
    expect(model.step).toBe(MOLD_STEP);
    const reel = turningParts(model).find((p) => p.motion.from === PRESS.feed)!;
    expect(travel(reel, 0.22)).toBeCloseTo(MOLD_STEP, 9);
  });

  it('webs move one step per cycle, in the feed window only, and count on from job to job', () => {
    const step = METAL_FEED.step;
    for (const p of [0, 0.3, PRESS.top, PRESS.feed])
      expect(webScroll(99, 7 + p, step)).toBeCloseTo(webScroll(0, 7, step), 9);
    expect((webScroll(0, 8, step) - webScroll(0, 7, step)) * WEB_SPEED.chain).toBeCloseTo(step, 9);
    expect(webScroll(0, 7 + 0.9, step)).toBeCloseTo(
      webScroll(0, 7, step) + (feedStep(0.9) * step) / WEB_SPEED.chain,
      9,
    );
    // Without a step they run with machine time, as before.
    expect(webScroll(12.5, 3)).toBe(12.5);
  });

  it('shafts that turn by the cycle do not jump when one job follows another', () => {
    const model = modelOf('metalElement');
    const end = machineCycles({ jobs: 0, work: 1 - 1e-9 }, model);
    const next = machineCycles({ jobs: 1, work: 0 }, model);
    expect(next - end).toBeLessThan(1e-6);
    for (const part of turningParts(model)) {
      const { turns, from, to } = part.motion;
      const a = turnAngle(end, turns, from, to);
      const b = turnAngle(next, turns, from, to);
      const d = Math.abs(((b - a + Math.PI) % (2 * Math.PI)) - Math.PI);
      expect(d).toBeLessThan(1e-4);
    }
  });
});

describe('packing: cartons are closed at the sealer, then leave', () => {
  const model = modelOf('packer');
  const flaps = keyedParts(model).slice(-2);

  it('folds both flaps while the carton stands still, and keeps them shut as it leaves', () => {
    expect(flaps).toHaveLength(2);
    for (const flap of flaps) {
      const k = flap.motion.keys;
      expect(Math.abs(keyPose(k, 0, pose()).angle)).toBeCloseTo(FLAP_OPEN, 9);
      expect(keyPose(k, SEAL.fold[1], pose()).angle).toBe(0);
      // No sideways move while folding; the carton has not started to move yet.
      expect(keyPose(k, SEAL.fold[1], pose()).at[0]).toBe(0);
      expect(SEAL.fold[1]).toBeLessThan(PRESS.feed);
      for (const p of PHASES.filter((p) => p >= SEAL.out[0])) expect(keyPose(k, p, pose()).angle).toBe(0);
    }
    // The two flaps fold toward each other.
    expect(Math.sign(flaps[0]!.motion.keys[0]!.angle!)).toBe(-Math.sign(flaps[1]!.motion.keys[0]!.angle!));
  });

  it('flaps go on with the carton at the speed of the conveyor', () => {
    const carton = model.flows.find((f) => f.stepped && f.count === 1 && f.path[0]![0] > 1)!;
    const pitch = carton.path[1]![0] - carton.path[0]![0];
    for (const flap of flaps)
      for (const p of [0.8, 0.9, 0.99])
        expect(keyPose(flap.motion.keys, p, pose()).at[0]).toBeCloseTo(feedStep(p) * pitch, 9);
  });
});

describe('poses depend only on how far the job has got', () => {
  const m1 = new THREE.Matrix4();
  const m2 = new THREE.Matrix4();

  it('the same job progress gives the same pose, whatever happened before', () => {
    for (const def of kinds) {
      const model = modelOf(def.type, variantOf(def));
      for (const part of model.moving.filter(
        (p) => p.motion.kind !== 'spin' && p.motion.kind !== 'swing' && p.motion.kind !== 'slide',
      ))
        for (const work of [0, 0.37, 0.81]) {
          const cycle = machineCycles({ jobs: 3, work }, model);
          poseMotion(m1, part.at[0]!, part.motion, 0, 0, cycle);
          poseMotion(m2, part.at[0]!, part.motion, 1234.5, 0, cycle);
          expect(m1.equals(m2), `${def.id} ${part.motion.kind}`).toBe(true);
        }
    }
  });
});

describe('level of detail', () => {
  it('switches to the simplified drawing far away, and back a little nearer', () => {
    expect(drawnFar(FAR - 1, false)).toBe(false);
    expect(drawnFar(FAR + 1, false)).toBe(true);
    expect(drawnFar(FAR - 1, true)).toBe(true);
    expect(drawnFar(FAR - 10, true)).toBe(false);
  });

  it('decides by the middle of that band for a floor that comes into view, whichever way the camera came', () => {
    expect(firstFar(FAR - 1)).toBe(true);
    expect(firstFar(FAR - 5)).toBe(false);
    expect(firstFar(FAR + 1)).toBe(drawnFar(FAR + 1, false));
  });

  it('keeps every mechanism in the simplified drawing, with fewer triangles', () => {
    const triangles = (m: MachineModel) =>
      m.fixed.reduce((n, p) => n + p.geometry.attributes['position']!.count / 3, 0);
    for (const def of kinds) {
      const near = modelOf(def.type, variantOf(def), 1);
      const far = modelOf(def.type, variantOf(def), 0);
      expect(far.moving.length, def.id).toBe(near.moving.length);
      expect(far.flows.length).toBe(near.flows.length);
      expect(triangles(far)).toBeLessThan(triangles(near));
    }
  });
});

describe('looking at a part of a machine', () => {
  it('looks at the port from in front of the machine, a few metres away', () => {
    for (const def of kinds) {
      const ports = portsOf(modelOf(def.type, variantOf(def)));
      for (const part of ['input', 'process', 'output'] as const) {
        const v = partView(def.id, part, ports, {});
        const distance = Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]);
        expect(distance).toBeGreaterThan(1.5);
        expect(distance).toBeLessThan(4.5);
        expect(v[1]).toBeGreaterThanOrEqual(1.7);
        // The target is the port, where the machine stands.
        const m = machineById.get(def.id)!;
        expect(Math.hypot(v[3] - m.x, v[5] - m.z)).toBeLessThan(5);
      }
    }
  });

  it('starts from the whole machine, and remembers the part until another machine is chosen', () => {
    const ui = useUi.getState();
    ui.selectMachine('DYE-01');
    expect(useUi.getState().machinePart).toBe('overview');
    const tick = useUi.getState().cameraTick;
    useUi.getState().viewMachinePart('input');
    expect(useUi.getState().machinePart).toBe('input');
    expect(useUi.getState().cameraTick).toBe(tick + 1);
    useUi.getState().selectMachine('DYE-02');
    expect(useUi.getState().machinePart).toBe('overview');
    useUi.getState().clearMachine();
    expect(useUi.getState().machinePart).toBe('overview');
  });
});

describe('the dyeing cycle on a live job', () => {
  const ID = 'DYE-01';
  const set = (progress: number | null, o: { job?: string; status?: string; running?: boolean } = {}) =>
    useLive.setState({
      connection: 'open',
      live: {
        running: o.running ?? true,
        speed: 1,
        machines: { [ID]: { status: o.status ?? 'RUNNING' } },
        flow: {
          machines: {
            [ID]: {
              state: progress === null ? 'WAITING_FOR_MATERIAL' : 'PROCESSING',
              job: progress === null ? null : { id: o.job ?? 'JOB-1', progress },
            },
          },
        },
      } as never,
    });
  const model = modelOf('dyeing');
  const [lid] = keyedParts(model);
  const pump = turningParts(model)[0]!;
  let now = 0;
  let d: Drive;
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) followJob(d, ID, 1 / 60, (now += 1000 / 60));
  };
  const lidAngle = () => keyPose(lid!.motion.keys, phaseOf(machineCycles(d, model)), pose()).angle;
  const pumpAngle = () =>
    turnAngle(machineCycles(d, model), pump.motion.turns, pump.motion.from, pump.motion.to);

  beforeEach(() => {
    now = 0;
    d = newDrive();
  });

  it('stops with the lid shut and the pump still on a fault, and carries on after recovery', () => {
    set(0.3);
    run(0.1);
    set(0.4);
    run(0.3);
    set(0.4, { status: 'FAULT' });
    const [angle, turned, work] = [lidAngle(), pumpAngle(), d.work];
    expect(angle).toBe(0);
    run(5);
    expect([lidAngle(), pumpAngle(), d.work]).toEqual([angle, turned, work]);
    set(0.5);
    run(2);
    expect(d.work).toBeCloseTo(0.5, 9);
    expect(pumpAngle()).not.toBe(turned);
  });

  it('finishes the job in hand when material runs out, then holds nothing', () => {
    set(0.9);
    run(0.1);
    expect(d.drawn).not.toBeNull();
    set(null);
    run(3);
    expect(d.work).toBeCloseTo(0, 9);
    expect(d.jobs).toBe(1);
    expect(d.drawn).toBeNull();
  });

  it('counts machine cycles on from one job to the next', () => {
    set(0.95);
    run(0.1);
    const before = machineCycles(d, model);
    set(0.05, { job: 'JOB-2' });
    run(1);
    expect(d.jobs).toBe(1);
    expect(machineCycles(d, model)).toBeCloseTo(before + 0.1, 6);
  });
});
