// @vitest-environment jsdom
import { MACHINES, type MachineStatus } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Arm,
  buildingColliders,
  type Collider,
  floorColliders,
  follow,
  MARGIN,
  span,
} from '../src/scene/camera/collision';
import { advanceDrive, BRAKE, type Drive, driveOf, EASE, PACE } from '../src/scene/machines/drive';
import { controlOf, machineModel, type ModelType, variantOf } from '../src/scene/machines/index';
import { PHASE_LABEL, phaseAt } from '../src/scene/machines/phases';
import { FLOOR_PATCH, MATERIALS, patch } from '../src/scene/materials/surfaces';
import { FINE_SEGMENTS, figureGeometry, figureUsers, lookOf, newSkeleton } from '../src/scene/people/figure';
import { PICK, PICK_DEPTH, picked, yields } from '../src/scene/pick';
import { pausedNow, setMachinePaused, toggleMachine } from '../src/sim/control';
import { useLive } from '../src/store/live';
import { useNotice } from '../src/store/notice';

const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/sim/link', () => ({ order: (o: unknown) => sent.push(o) }));

const ID = 'WVG-01';
const live = (statuses: Record<string, MachineStatus>, running = true) =>
  useLive.setState({
    connection: 'open',
    source: 'browser',
    live: {
      running,
      speed: 1,
      machines: Object.fromEntries(Object.entries(statuses).map(([id, status]) => [id, { status }])),
      flow: {
        machines: Object.fromEntries(
          Object.keys(statuses).map((id) => [id, { state: 'PROCESSING', job: { progress: 0.4 } }]),
        ),
      },
    } as never,
  } as never);

describe('the stop button', () => {
  // Each test long after the one before, so that nothing asked in one is still awaited in the next.
  let clock = 0;
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue((clock += 10_000));
    sent.length = 0;
    live({ [ID]: 'RUNNING', 'WVG-02': 'RUNNING', 'DYE-01': 'FAULT' });
  });

  it('pauses that machine alone, in the simulation, and says so briefly', () => {
    expect(toggleMachine(ID)).toBe(true);
    expect(sent).toEqual([{ action: 'machine', machineId: ID, pause: true }]);
    expect(useNotice.getState().text).toBe(`Machine paused · ${ID}`);
    // The button shows the pause at once, before the simulation answers.
    expect(pausedNow(ID)).toBe(true);
    expect(pausedNow('WVG-02')).toBe(false);
  });

  it('does not ask twice while the answer is on its way', () => {
    setMachinePaused(ID, true);
    expect(setMachinePaused(ID, true)).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it('resumes a paused machine', () => {
    live({ [ID]: 'PAUSED' });
    expect(pausedNow(ID)).toBe(true);
    expect(toggleMachine(ID)).toBe(true);
    expect(sent.at(-1)).toEqual({ action: 'machine', machineId: ID, pause: false });
    expect(useNotice.getState().text).toBe(`Machine resumed · ${ID}`);
  });

  it('works while the whole simulation is paused', () => {
    live({ [ID]: 'RUNNING' }, false);
    expect(toggleMachine(ID)).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('leaves alone a machine that is down for another reason, and storage cranes', () => {
    expect(setMachinePaused('DYE-01', true)).toBe(false);
    expect(useNotice.getState().text).toBe('DYE-01 is stopped already');
    const crane = MACHINES.find((m) => m.stageId === 'wh')!;
    expect(setMachinePaused(crane.id, true)).toBe(false);
    expect(sent).toHaveLength(0);
  });
});

describe('a paused machine as drawn', () => {
  const set = (status: MachineStatus) => live({ [ID]: status });
  const run = (d: Drive, seconds: number) => {
    const before = d.time;
    for (let i = 0; i < seconds * 60; i++) advanceDrive(d, ID, 1 / 60);
    return d.time - before;
  };

  it('stops quickly, keeps its phase, and starts again from it without a jump', () => {
    set('RUNNING');
    const d = { ...driveOf(ID) };
    run(d, 5);
    expect(PACE.PAUSED).toBe(0);
    expect(BRAKE).toBeGreaterThan(EASE * 3);
    set('PAUSED');
    run(d, 1);
    const held = { time: d.time, work: d.work };
    expect(run(d, 10)).toBe(0);
    expect(d.time).toBe(held.time);
    expect(d.work).toBeCloseTo(held.work, 6);
    set('RUNNING');
    // The first frames move a little, as a machine does starting up; nothing is reset.
    advanceDrive(d, ID, 1 / 60);
    expect(d.time).toBeGreaterThan(held.time);
    expect(d.time - held.time).toBeLessThan(0.01);
    run(d, 3);
    expect(d.time).toBeGreaterThan(held.time + 1);
  });

  it('shows the phase as Paused, apart from a stop for a fault', () => {
    expect(phaseAt([], 0.4, 'PAUSED', true)).toBe('PAUSED');
    expect(phaseAt([], 0.4, 'PAUSED', false)).toBe('PAUSED');
    expect(phaseAt([], 0.4, 'FAULT', true)).toBe('STOPPED');
    expect(PHASE_LABEL.PAUSED).toBe('Paused');
  });
});

describe('where the stop button is', () => {
  it('every kind of machine has one on its panel', () => {
    const seen = new Set<string>();
    for (const m of MACHINES) {
      if (m.stageId === 'wh') continue;
      const key = `${m.type}:${variantOf(m)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const model = machineModel(m.type as ModelType, variantOf(m));
      const c = controlOf(model);
      expect(c.box, key).toBe(false);
      expect(c.at[1], key).toBeGreaterThan(0.5);
      expect(c.at[1], key).toBeLessThan(2.2);
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('picking', () => {
  const hit = (distance: number, rank?: number) => ({
    distance,
    object: { userData: rank === undefined ? {} : { pick: rank } } as THREE.Object3D,
  });

  it('the nearest wins, unless something more specific is just behind it', () => {
    expect(picked([hit(5, PICK.machine), hit(5.3, PICK.person)])!.distance).toBe(5.3);
    expect(picked([hit(5, PICK.goods), hit(5.5, PICK.control)])!.distance).toBe(5.5);
    expect(picked([hit(5, PICK.person), hit(5.2, PICK.machine)])!.distance).toBe(5);
  });

  it('what is hidden behind a machine cannot be picked through it', () => {
    expect(picked([hit(5, PICK.machine), hit(5 + PICK_DEPTH + 0.1, PICK.person)])!.distance).toBe(5);
    expect(picked([hit(5, PICK.machine), hit(7, PICK.control)])!.distance).toBe(5);
  });

  it('things that cannot be picked are passed over', () => {
    expect(picked([hit(1), hit(5, PICK.door)])!.distance).toBe(5);
    expect(picked([hit(1)])).toBeNull();
  });

  it('a handler leaves the event to a more specific target close behind', () => {
    const hits = [hit(5, PICK.machine), hit(5.4, PICK.control)];
    expect(yields({ intersections: hits, distance: 5 }, PICK.machine)).toBe(true);
    expect(yields({ intersections: hits, distance: 5.4 }, PICK.control)).toBe(false);
    expect(
      yields({ intersections: [hit(5, PICK.machine), hit(9, PICK.person)], distance: 5 }, PICK.machine),
    ).toBe(false);
  });
});

describe('camera collision', () => {
  const wall: Collider = { kind: 'wall', min: [-1, 0, -20], max: [1, 6, 20] };
  const at = (
    arm: Arm,
    target: readonly number[],
    dir: readonly number[],
    want: number,
    cs = [wall],
    s = 1,
  ) => {
    let d = 0;
    for (let i = 0; i < s * 60; i++) d = follow(arm, target as never, dir as never, want, cs, 1 / 60);
    return d;
  };
  const fresh = (): Arm => ({ shown: 0, free: true });

  it('finds where a ray runs through a box', () => {
    expect(span([-10, 1, 0], [1, 0, 0], wall)).toEqual([9, 11]);
    expect(span([-10, 1, 0], [1, 0, 0], wall, 0.5)).toEqual([8.5, 11.5]);
    expect(span([-10, 1, 0], [-1, 0, 0], wall)).toBeNull();
    expect(span([-10, 10, 0], [1, 0, 0], wall)).toBeNull();
  });

  it('a view that is set is left as it is', () => {
    const arm = fresh();
    expect(follow(arm, [-10, 1, 0], [1, 0, 0], 25, [wall], 1 / 60)).toBe(25);
  });

  it('backing away toward a wall stops in front of it, and the wanted distance is kept', () => {
    const arm = fresh();
    at(arm, [-10, 1, 0], [1, 0, 0], 5);
    const d = at(arm, [-10, 1, 0], [1, 0, 0], 30);
    expect(d).toBeCloseTo(9 - MARGIN, 5);
    // Coming back in, it follows at once.
    expect(at(arm, [-10, 1, 0], [1, 0, 0], 4, [wall], 0.1)).toBeCloseTo(4, 5);
  });

  it('turning around the target does not carry it through a wall', () => {
    const arm = fresh();
    const r = 6;
    let worst = -Infinity;
    // Target 4 m from the wall; the camera swings from away from it to toward it, a little each frame.
    for (let k = 0; k <= 180; k++) {
      const a = Math.PI - (k / 180) * Math.PI;
      const dir = [Math.cos(a), 0, Math.sin(a)];
      const d = follow(arm, [-5, 1, 0], dir as never, r, [wall], 1 / 60);
      worst = Math.max(worst, -5 + dir[0]! * d);
    }
    expect(worst).toBeLessThanOrEqual(-1 - MARGIN + 1e-6);
  });

  it('from beyond a wall, coming closer stops at it', () => {
    const arm = fresh();
    at(arm, [-10, 1, 0], [1, 0, 0], 20);
    expect(at(arm, [-10, 1, 0], [1, 0, 0], 8)).toBeCloseTo(11 + MARGIN, 5);
  });

  it('out of a box it found itself in, smoothly and toward the target', () => {
    const arm = fresh();
    at(arm, [-10, 1, 0], [1, 0, 0], 10, []);
    const first = follow(arm, [-10, 1, 0], [1, 0, 0], 10, [wall], 1 / 60);
    expect(first).toBeLessThan(10);
    expect(first).toBeGreaterThan(9 - MARGIN);
    expect(at(arm, [-10, 1, 0], [1, 0, 0], 10)).toBeCloseTo(9 - MARGIN, 3);
  });

  it('a box that holds the target is looked at from inside', () => {
    const arm = fresh();
    at(arm, [0, 1, 0], [1, 0, 0], 3);
    expect(at(arm, [0, 1, 0], [1, 0, 0], 6)).toBeCloseTo(6, 5);
  });

  it('holds steady without jitter while stopped', () => {
    const arm = fresh();
    at(arm, [-10, 1, 0], [1, 0, 0], 5);
    const seen: number[] = [];
    for (let i = 0; i < 120; i++)
      seen.push(follow(arm, [-10, 1, 0], [1, 0, 0], 30 + (i % 2), [wall], 1 / 60));
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(1e-9);
  });

  it('a floor has its four walls and its machines; other buildings are blocks', () => {
    const list = floorColliders('F2-1', {});
    expect(list.filter((c) => c.kind === 'wall')).toHaveLength(8);
    expect(list.filter((c) => c.kind === 'machine').length).toBe(
      MACHINES.filter((m) => m.floorId === 'F2-1').length,
    );
    expect(buildingColliders('F2').every((c) => c.kind === 'building')).toBe(true);
    expect(buildingColliders('F2').length).toBe(buildingColliders(null).length - 1);
  });
});

describe('the finer worker', () => {
  it('is rounder, on the same seventeen bones, and has a shape of its own shared by everybody', () => {
    const users = figureUsers();
    const plain = figureGeometry(lookOf(0), true);
    const fine = figureGeometry(lookOf(0), true, true);
    expect(FINE_SEGMENTS).toBeGreaterThan(17);
    expect(fine.index!.count).toBeGreaterThan(plain.index!.count * 1.5);
    expect(fine.index!.count).toBeLessThan(plain.index!.count * 2.5);
    expect(newSkeleton().bones).toHaveLength(17);
    const bones = fine.getAttribute('skinIndex').array;
    expect(Math.max(...bones)).toBeLessThan(17);
    // Not the near shape, which stays as it is; but one fine shape for all, as near and far are.
    expect(fine.getAttribute('position')).not.toBe(plain.getAttribute('position'));
    expect(figureGeometry(lookOf(1), true).getAttribute('position')).toBe(plain.getAttribute('position'));
    expect(figureGeometry(lookOf(5), true, true).getAttribute('position')).toBe(
      fine.getAttribute('position'),
    );
    expect(figureUsers()).toEqual(users);
    fine.dispose();
  });
});

describe('daylight through the windows', () => {
  const compiled = (m: THREE.Material) => {
    const lib = THREE.ShaderLib.standard;
    const s = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} };
    m.onBeforeCompile(s as never, undefined as never);
    return s.fragmentShader;
  };

  it('falls in from both long walls, and is worked out in the floor shader alone', () => {
    const f = compiled(patch(MATERIALS.paint.clone() as THREE.MeshStandardMaterial, FLOOR_PATCH));
    expect(f).toContain('vec3 windowLight(vec3 w)');
    expect(f).toMatch(/float sun = /);
    expect(f).toMatch(/float sky = /);
    expect(f).toContain('diffuseColor.rgb *= 1. + windowLight(vWorld);');
    // Off where there is no daylight inside: at night, outside, and in the inspection light.
    expect(f).toContain('if (uLampsOn.z < .01) return vec3(0.);');
  });
});
