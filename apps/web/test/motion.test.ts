import { MACHINES, PROFILES, slotCount, WAREHOUSES, type WarehouseLive } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceDrive, type Drive, followJob, newDrive } from '../src/scene/machines/drive';
import { machineModel, type ModelType, variantOf } from '../src/scene/machines/index';
import { poseMotion } from '../src/scene/machines/MachineBatch';
import {
  dialAngle,
  feedStep,
  type KeyPose,
  keyPose,
  PRESS,
  pressStroke,
  rollerSpeed,
  trackAt,
} from '../src/scene/machines/motion';
import type { MovingPart, PressMotion } from '../src/scene/machines/types';
import { loom, PICK_HZ, EYE_LAP, SHED_AMP, SHED_HZ, TAPE_SPEED, WARP } from '../src/scene/machines/weaving';
import {
  BED_Y,
  craneAt,
  CraneClock,
  type CraneMove,
  LIFT,
  newPose,
  STEPS,
} from '../src/scene/warehouse/crane';
import { BASE, BAY, RACK_X, slotPosition } from '../src/scene/warehouse/slots';
import { useLive } from '../src/store/live';
import { WEB_SPEED } from '../src/scene/materials/surfaces';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
});

const models = [
  ...new Map(MACHINES.filter((m) => m.type !== 'asrs').map((m) => [`${m.type}:${variantOf(m)}`, m])).values(),
].map((m) => ({ type: m.type, model: machineModel(m.type as ModelType, variantOf(m), 1) }));
const boxOf = (part: Pick<MovingPart, 'parts'>) => {
  const box = new THREE.Box3();
  for (const p of part.parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return box;
};
interface Press {
  type: string;
  part: MovingPart;
  motion: PressMotion;
}
const presses: Press[] = models.flatMap(({ type, model }) =>
  model.moving.flatMap((part) => (part.motion.kind === 'press' ? [{ type, part, motion: part.motion }] : [])),
);
const steps = Array.from({ length: 401 }, (_, i) => i / 400);
const matrix = new THREE.Matrix4();
const pose = (part: MovingPart, k: number, cycle: number, t = 0) => {
  poseMotion(matrix, part.at[k]!, part.motion, t, 0, cycle);
  const e = matrix.elements;
  return { pos: new THREE.Vector3(e[12], e[13], e[14]), turned: e[0] !== 1 || e[5] !== 1 || e[10] !== 1 };
};

describe('press cycle', () => {
  it('stays within its limits, reaches both, and rests at each', () => {
    const v = steps.map(pressStroke);
    expect(Math.min(...v)).toBe(0);
    expect(Math.max(...v)).toBe(1);
    expect(pressStroke(0)).toBe(0);
    expect(pressStroke(1)).toBe(0);
    expect(pressStroke((PRESS.bottom + PRESS.lift) / 2)).toBe(1);
  });

  it('moves without jumps', () => {
    for (let i = 1; i < steps.length; i++)
      expect(Math.abs(pressStroke(steps[i]!) - pressStroke(steps[i - 1]!))).toBeLessThan(0.02);
  });

  it('goes down, then up: one stroke per cycle', () => {
    const v = steps.map(pressStroke);
    const top = v.lastIndexOf(1);
    for (let i = 1; i < v.length; i++) {
      if (i <= top) expect(v[i]!).toBeGreaterThanOrEqual(v[i - 1]!);
      else expect(v[i]!).toBeLessThanOrEqual(v[i - 1]!);
    }
  });

  it('feeds material only while the tool is clear', () => {
    for (const p of steps) if (feedStep(p) > 0 && p < 1) expect(pressStroke(p)).toBe(0);
  });

  it('turns a dial one nest per cycle, and holds it under the stroke', () => {
    for (const p of steps)
      if (pressStroke(p) > 0) expect(dialAngle(3 + p, 8)).toBeCloseTo((3 * Math.PI) / 4, 9);
    expect(dialAngle(3.9999, 8)).toBeCloseTo(Math.PI, 3);
  });
});

describe('presses on the machines', () => {
  it('are found on every machine that has one', () => {
    expect(new Set(presses.map((p) => p.type))).toEqual(
      new Set(['formingPress', 'rotaryAssembly', 'metalElement', 'molding', 'finishing', 'labeler']),
    );
  });

  it.each(presses.map((p) => [p.type, p] as const))(
    '%s moves along one axis only, and does not turn',
    (_, p) => {
      const axis = p.motion.axis;
      for (const k of p.part.at.keys())
        for (const s of steps) {
          const { pos, turned } = pose(p.part, k, 7 + s);
          expect(turned).toBe(false);
          for (const other of (['x', 'y', 'z'] as const).filter((a) => a !== axis))
            expect(pos[other]).toBe(p.part.at[k]!['xyz'.indexOf(other) as 0 | 1 | 2]);
        }
    },
  );

  it.each(presses.map((p) => [p.type, p] as const))(
    '%s keeps the tool face in front and the ram in its frame',
    (_, p) => {
      const { axis, stroke, guide } = p.motion;
      const box = boxOf(p.part);
      const forward = Math.sign(stroke);
      // The pivot is the working face: nothing lies beyond it.
      const face = forward > 0 ? box.max[axis] : box.min[axis];
      expect(Math.abs(face)).toBeLessThan(0.012);
      const tail = forward > 0 ? box.min[axis] : box.max[axis];
      for (const at of p.part.at) {
        const rest = at['xyz'.indexOf(axis) as 0 | 1 | 2];
        for (const limit of [rest, rest + stroke])
          // At either end of the stroke the ram still reaches into what guides it.
          expect((guide - (limit + tail)) * forward, `${p.type} at ${limit}`).toBeGreaterThan(0.02);
        // ...and the tool never gets as far as the guide.
        expect((rest - guide) * forward).toBeGreaterThan(0.05);
      }
    },
  );

  it.each(presses.map((p) => [p.type, p] as const))(
    '%s never goes below the floor or out of the machine',
    (_, p) => {
      const { footprint } = PROFILES[p.type as ModelType];
      const box = boxOf(p.part);
      for (const k of p.part.at.keys())
        for (const s of [0, 0.42]) {
          const b = box.clone().translate(pose(p.part, k, s).pos);
          expect(b.min.y).toBeGreaterThan(0.5);
          expect(Math.max(-b.min.x, b.max.x)).toBeLessThan(footprint[0] / 2);
          expect(Math.max(-b.min.z, b.max.z)).toBeLessThan(footprint[1] / 2);
        }
    },
  );

  it('meets fixed material, or a part in a nest, exactly at the end of the stroke', () => {
    // Nearest surface below the tool, measured with a ray through the axis of the press.
    const down = (type: string, variant = '') => {
      const model = machineModel(type as ModelType, variant, 1);
      const part = model.moving.find((m) => m.motion.kind === 'press')!;
      const motion = part.motion as PressMotion;
      // Nests, and the parts that lie in them while the tool is down.
      const nests = model.moving.filter((m) => m.motion.kind === 'dial' || m.motion.kind === 'keys');
      const solids = [
        ...model.fixed.map((x) => ({ x, at: new THREE.Vector3() })),
        ...nests.flatMap((n) => n.parts.map((x) => ({ x, at: pose(n, 0, 0.42).pos }))),
      ].map(({ x, at }) => {
        const mesh = new THREE.Mesh(x.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        mesh.position.copy(at);
        mesh.updateMatrixWorld();
        return mesh;
      });
      const from = new THREE.Vector3(...part.at[0]!);
      const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObjects(solids)[0]!;
      return hit.distance + motion.stroke;
    };
    for (const type of ['formingPress', 'metalElement', 'rotaryAssembly'])
      expect(Math.abs(down(type)), type).toBeLessThan(0.015);
  });

  it('strikes nests, not the gaps between them', () => {
    const model = machineModel('rotaryAssembly');
    const part = model.moving.find((m) => m.motion.kind === 'press')!;
    for (const [x, , z] of part.at) {
      const turn = Math.atan2(z, x) / (Math.PI / 4);
      expect(Math.abs(turn - Math.round(turn))).toBeLessThan(1e-9);
      expect(Math.hypot(x, z)).toBeCloseTo(0.85, 9);
    }
  });

  it('keeps the bag under the gripper of the packer while it is carried', () => {
    const model = machineModel('packer');
    const [beam, gripper, bag] = model.moving.filter((m) => m.motion.kind === 'track') as MovingPart[];
    for (const s of steps) {
      const [a, b, c] = [beam!, gripper!, bag!].map((m) => pose(m, 0, s).pos.clone());
      // The rod of the gripper stands in the carriage.
      expect(b!.x).toBeCloseTo(a!.x, 9);
      expect(b!.z).toBeCloseTo(a!.z, 9);
      expect(b!.y + 1.54).toBeGreaterThan(a!.y);
      if (s >= 0.16 && s <= 0.6) {
        expect(c!.x).toBeCloseTo(b!.x, 9);
        expect(c!.z).toBeCloseTo(b!.z, 9);
        expect(b!.y - c!.y).toBeCloseTo(0.07, 9);
      }
    }
  });
});

describe('machine motion in general', () => {
  it('does not drift: the same moment always gives the same pose', () => {
    for (const { model } of models)
      for (const part of model.moving) {
        poseMotion(matrix, part.at[0]!, part.motion, 12.34, 0, 3.21);
        const first = matrix.toArray();
        for (let i = 0; i < 500; i++) poseMotion(matrix, part.at[0]!, part.motion, i * 0.37, 0, i * 0.173);
        poseMotion(matrix, part.at[0]!, part.motion, 12.34, 0, 3.21);
        expect(matrix.toArray()).toEqual(first);
      }
  });

  it('never scales a moving part: it is either there at full size, or not there at all', () => {
    const size = new THREE.Vector3();
    const pose: KeyPose = { at: [0, 0, 0], angle: 0, show: true };
    for (const { model } of models)
      for (const part of model.moving)
        for (const s of [0, 0.2, 0.4, 0.6, 0.8]) {
          poseMotion(matrix, part.at[0]!, part.motion, s * 10, 0, s);
          size.setFromMatrixScale(matrix);
          const away =
            part.motion.kind === 'keys' &&
            !keyPose(part.motion.keys, s / (part.motion.period ?? 1), pose).show;
          for (const v of size.toArray()) expect(v).toBeCloseTo(away ? 0 : 1, 6);
        }
  });

  it('comes to rest at each stop of a track', () => {
    const keys = [
      { t: 0.2, at: [0, 0, 0] as [number, number, number] },
      { t: 0.6, at: [0, 2, 0] as [number, number, number] },
    ];
    const out: [number, number, number] = [0, 0, 0];
    expect(trackAt(keys, 0, out)[1]).toBe(0);
    expect(trackAt(keys, 0.4, out)[1]).toBeCloseTo(1, 9);
    expect(trackAt(keys, 1, out)[1]).toBe(2);
    expect(trackAt(keys, 0.21, out)[1]).toBeLessThan(0.01);
  });

  it('has a cycle count wherever something follows the cycle', () => {
    for (const { type, model } of models) {
      const follows =
        model.flows.some((f) => f.stepped) ||
        model.moving.some((m) => ['press', 'track', 'dial'].includes(m.motion.kind));
      if (follows) expect(model.cycles, type).toBeGreaterThan(0);
      // Whole cycles, so that one job runs into the next without a jump.
      expect(Number.isInteger(model.cycles ?? 1)).toBe(true);
    }
  });
});

describe('cycle and job on the server', () => {
  const ID = 'SLD-FORM-01';
  const set = (
    progress: number | null,
    o: { job?: string; status?: string; running?: boolean; speed?: number } = {},
  ) =>
    useLive.setState({
      connection: 'open',
      live: {
        running: o.running ?? true,
        speed: o.speed ?? 1,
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
  let now = 0;
  let d: Drive;
  const run = (seconds: number, fps = 60) => {
    for (let i = 0; i < seconds * fps; i++) followJob(d, ID, 1 / fps, (now += 1000 / fps));
  };
  beforeEach(() => {
    now = 0;
    d = newDrive();
    set(0.2);
    run(0.1);
  });

  it('starts from what the server says and follows it without running ahead', () => {
    expect(d.work).toBe(0.2);
    set(0.3);
    run(0.25);
    expect(d.work).toBeGreaterThan(0.22);
    expect(d.work).toBeLessThan(0.3);
    run(3);
    expect(d.work).toBeCloseTo(0.3, 9);
  });

  it('does not depend on the frame rate', () => {
    const at = [15, 60, 144].map((fps) => {
      now = 0;
      d = newDrive();
      set(0.2);
      run(0.1, fps);
      set(0.3);
      run(0.4, fps);
      return d.work;
    });
    for (const v of at) expect(v).toBeCloseTo(at[0]!, 1);
  });

  it('holds on a pause and on a fault, and goes on from there', () => {
    for (const stop of [{ running: false }, { status: 'FAULT' }, { status: 'MAINTENANCE' }]) {
      now = 0;
      d = newDrive();
      set(0.2);
      run(0.1);
      set(0.4);
      run(0.2);
      set(0.4, stop);
      const held = d.work;
      run(5);
      expect(d.work).toBe(held);
      set(0.4);
      run(2);
      expect(d.work).toBeCloseTo(0.4, 9);
    }
  });

  it('finishes one job before the next begins, and returns to rest when there is none', () => {
    set(0.95);
    run(1);
    set(0.1, { job: 'JOB-2' });
    run(0.1);
    expect(d.work).toBeGreaterThan(0.9);
    run(1);
    expect(d.work).toBeCloseTo(0.1, 9);
    set(null);
    run(1);
    expect(d.work).toBeCloseTo(0, 9);
  });

  it('keeps up through rapid changes of speed', () => {
    let progress = 0.2;
    for (const speed of [1, 5, 2, 5, 1, 5, 1]) {
      progress += 0.02 * speed;
      set(progress, { speed });
      run(0.5);
      expect(d.work).toBeLessThanOrEqual(progress + 1e-9);
      expect(progress - d.work).toBeLessThan(0.02);
    }
    run(1);
    expect(d.work).toBeCloseTo(progress, 9);
  });

  it('starts again from the server after being out of view', () => {
    set(0.9);
    now += 60_000;
    run(1 / 60);
    expect(d.work).toBe(0.9);
  });

  it('survives a reset of the simulation', () => {
    set(0.05);
    run(0.1);
    expect(d.work).toBe(0.05);
  });

  it('counts as movement, so that the machine is drawn', () => {
    set(0.5);
    expect(advanceDrive(newDrive(), ID, 1 / 60)).toBe(true);
  });
});

describe('storage crane', () => {
  const w = WAREHOUSES[0]!;
  const moves: CraneMove[] = [0, 5, slotCount(w) - 1].flatMap((slot) =>
    [true, false].flatMap((inbound) =>
      [null, 3].map((start) => ({ slot, inbound, start, itemId: w.items[0]!.id })),
    ),
  );
  const end = (w.bays * BAY) / 2;

  it('stays on its rail and between the lowest and highest level', () => {
    for (const m of moves)
      for (const p of steps) {
        const c = craneAt(w, m, p, newPose());
        expect(Math.abs(c.z)).toBeLessThanOrEqual(end + 0.86);
        expect(c.y).toBeGreaterThanOrEqual(BASE - 1e-9);
        expect(c.y).toBeLessThanOrEqual(slotPosition(w, slotCount(w) - 1).y + LIFT + 1e-9);
        expect(Math.abs(c.x)).toBeLessThanOrEqual(RACK_X + 1e-9);
      }
  });

  it('travels only with the forks drawn in', () => {
    for (const m of moves) {
      let last = craneAt(w, m, 0, newPose());
      for (const p of steps.slice(1)) {
        const c = craneAt(w, m, p, newPose());
        if (Math.abs(c.z - last.z) > 1e-9) expect(Math.abs(c.x)).toBeLessThan(1e-9);
        last = c;
      }
    }
  });

  it('keeps the pallet on the forks while it carries it', () => {
    for (const m of moves)
      for (const p of steps) {
        const c = craneAt(w, m, p, newPose());
        if (c.carrying) expect(c.load).toEqual([c.x, c.y, c.z]);
      }
  });

  it('takes a pallet from where it stands and puts it exactly in its slot', () => {
    for (const m of moves.filter((x) => x.inbound)) {
      const at = slotPosition(w, m.slot);
      const before = craneAt(w, m, STEPS.reach - 0.01, newPose());
      expect(before.load).toEqual([-RACK_X, BED_Y, end + 0.85]);
      expect(craneAt(w, m, 1, newPose()).load).toEqual([at.x, at.y, at.z]);
    }
    for (const m of moves.filter((x) => !x.inbound)) {
      const at = slotPosition(w, m.slot);
      expect(craneAt(w, m, 0, newPose()).load).toEqual([at.x, at.y, at.z]);
      const after = craneAt(w, m, 1, newPose());
      expect(after.load[0]).toBe(RACK_X);
      expect(after.load[1]).toBe(BED_Y);
    }
  });

  it('never makes the pallet jump', () => {
    for (const m of moves) {
      let last = craneAt(w, m, 0, newPose()).load;
      for (const p of steps.slice(1)) {
        const { load } = craneAt(w, m, p, newPose());
        expect(Math.hypot(...load.map((v, i) => v - last[i]!))).toBeLessThan(1);
        last = load;
      }
    }
  });

  it('starts each movement where the last one ended', () => {
    const out = craneAt(w, { slot: 7, inbound: true, start: null, itemId: null }, 1, newPose());
    const next = craneAt(w, { slot: 2, inbound: false, start: 7, itemId: null }, 0, newPose());
    expect(next.z).toBeCloseTo(out.z, 9);
    expect(next.y).toBeCloseTo(out.y, 9);
    const back = craneAt(w, { slot: 2, inbound: false, start: 7, itemId: null }, 1, newPose());
    const third = craneAt(w, { slot: 9, inbound: true, start: null, itemId: null }, 0, newPose());
    expect(third.z).toBeCloseTo(back.z, 9);
    expect(third.y).toBeCloseTo(back.y, 9);
  });

  const live = (o: Partial<WarehouseLive['crane']>, recent: unknown[] = []) =>
    ({
      crane: {
        busy: true,
        slot: 4,
        direction: 'INBOUND',
        itemId: 'x',
        progress: 0,
        start: null,
        move: 10,
        ...o,
      },
      recent,
    }) as unknown as WarehouseLive;

  it('follows the progress on the server, and holds on a pause or a fault', () => {
    const c = new CraneClock();
    c.advance(live({ progress: 0.25 }), 1 / 60, true);
    expect(c.at).toBe(10.25);
    const next = live({ progress: 0.5 });
    for (let i = 0; i < 15; i++) c.advance(next, 1 / 60, true);
    const held = c.at;
    expect(held).toBeGreaterThan(10.3);
    expect(held).toBeLessThan(10.5);
    for (let i = 0; i < 600; i++) c.advance(next, 1 / 60, false);
    expect(c.at).toBe(held);
    for (let i = 0; i < 60; i++) c.advance(next, 1 / 60, true);
    expect(c.at).toBe(10.5);
  });

  it('finishes a movement before it begins the next', () => {
    const c = new CraneClock();
    c.advance(live({ progress: 0.75 }), 1 / 60, true);
    const next = live({ progress: 0.25, move: 11, slot: 8, direction: 'OUTBOUND' }, [
      { slot: 4, direction: 'INBOUND', itemId: 'x' },
    ]);
    c.advance(next, 1 / 60, true);
    expect(c.move).toMatchObject({ slot: 4, inbound: true });
    for (let i = 0; i < 60; i++) c.advance(next, 1 / 60, true);
    expect(c.move).toMatchObject({ slot: 8, inbound: false });
    expect(c.p).toBeCloseTo(0.25, 9);
  });
});

describe('loom', () => {
  const model = loom();
  const find = (f: (p: MovingPart) => boolean) => model.moving.filter(f);
  const heddles = find((p) => p.motion.kind === 'slide' && p.motion.axis === 'y')[0]!;
  const [back, front] = find(
    (p) => p.motion.kind === 'swing' && p.motion.axis === 'x' && p.motion.hz === SHED_HZ,
  );
  const reed = find((p) => p.motion.kind === 'swing' && p.motion.axis === 'x' && p.motion.hz === PICK_HZ)[0]!;
  const needle = find((p) => p.motion.kind === 'swing' && p.motion.axis === 'y')[0]!;
  const m = new THREE.Matrix4();
  const place = (part: MovingPart, k: number, t: number, local: [number, number, number]) => {
    poseMotion(m, part.at[k]!, part.motion, t, part.stagger * k, 0);
    return new THREE.Vector3(...local).applyMatrix4(m);
  };
  const angle = (part: MovingPart, t: number) => {
    poseMotion(m, part.at[0]!, part.motion, t, 0, 0);
    return new THREE.Euler().setFromRotationMatrix(
      m,
      'axis' in part.motion && part.motion.axis === 'y' ? 'YXZ' : 'XYZ',
    );
  };
  const times = Array.from({ length: 97 }, (_, i) => i / 41);

  it('keeps every warp end in the eye of its heddle, from the lease rod to the fell, as the shed opens and closes', () => {
    expect(back && front).toBeTruthy();
    for (const t of times)
      for (const k of [0, 1]) {
        // The eye of the first frame of each group, at the warp's height at rest.
        const eye = place(heddles, k, t, [0, 0.07, 0]).y;
        // Both lengths pass through the eye, where the heddle has it, along the warp: within the 8 mm of the eye, as a
        // swing that follows a sine is only close to the exact turn of asin(a sin).
        const segs = [
          [place(back!, k, t, [0, 0, 0]), place(back!, k, t, [0, 0, WARP.eye - WARP.lease + EYE_LAP])],
          [place(front!, k, t, [0, 0, 0]), place(front!, k, t, [0, 0, WARP.eye - WARP.fell - EYE_LAP])],
        ] as const;
        for (const [a, b] of segs) {
          const p = new THREE.Vector3();
          new THREE.Line3(a, b).closestPointToPoint(new THREE.Vector3(a.x, eye, WARP.eye), true, p);
          expect(Math.hypot(p.y - eye, p.z - WARP.eye), `${t} ${k}`).toBeLessThan(0.008);
        }
        // The ends stay fixed at the lease rod and at the fell.
        expect(place(back!, k, t, [0, 0, 0]).toArray()).toEqual(back!.at[k]);
        expect(place(front!, k, t, [0, 0, 0]).toArray()).toEqual(front!.at[k]);
      }
    // The two groups open the shed: one up while the other is down.
    const t = 1 / (4 * SHED_HZ);
    expect(place(heddles, 0, t, [0, 0, 0]).y - place(heddles, 1, t, [0, 0, 0]).y).toBeCloseTo(
      2 * SHED_AMP,
      6,
    );
  });

  it('beats up when the heddles cross, and lays the weft across the open shed with the reed back', () => {
    for (let n = 0; n < 6; n++) {
      const beat = n / PICK_HZ;
      expect(place(heddles, 0, beat, [0, 0, 0]).y).toBeCloseTo(WARP.y - 0.07, 6);
      expect(angle(reed, beat).x).toBeCloseTo((reed.motion as { amp: number }).amp, 6);
      const open = (n + 0.5) / PICK_HZ;
      expect(Math.abs(place(heddles, 0, open, [0, 0, 0]).y - (WARP.y - 0.07))).toBeCloseTo(SHED_AMP, 6);
      expect(angle(reed, open).x).toBeCloseTo(-(reed.motion as { amp: number }).amp, 6);
      expect(angle(needle, open).y).toBeCloseTo(-(needle.motion as { amp: number }).amp, 6);
      expect(angle(needle, beat).y).toBeCloseTo((needle.motion as { amp: number }).amp, 6);
    }
  });

  it('turns its rollers with the web they carry, without slipping', () => {
    const spins = model.moving.filter((p) => p.motion.kind === 'spin');
    const speedAt = (y: number, z: number) =>
      (
        spins.find((p) => p.at.some((a) => Math.abs(a[1] - y) < 1e-6 && Math.abs(a[2] - z) < 1e-6))!
          .motion as {
          speed: number;
        }
      ).speed;
    // take-up rollers and collection reels: the tape
    expect(speedAt(1.32, 0.94) * 0.07).toBeCloseTo(TAPE_SPEED, 9);
    expect(speedAt(0.58, 1.34) * 0.225).toBeCloseTo(TAPE_SPEED, 9);
    // warp beams and guide rollers: the warp, the same for all
    const warp = [speedAt(0.8, -1.42) * 0.36, speedAt(1.66, -1.42) * 0.31, speedAt(1.44, -0.98) * 0.06];
    for (const w of warp) expect(w).toBeCloseTo(warp[0]!, 9);
    expect(warp[0]).toBeGreaterThan(TAPE_SPEED);
    expect(rollerSpeed(1, 0.5)).toBe(2);
  });

  it('stops every part together: nothing moves while machine time stands still', () => {
    const at = 12.34;
    const still = model.moving.map((p) => {
      poseMotion(m, p.at[0]!, p.motion, at, 0, 0);
      return m.clone();
    });
    model.moving.forEach((p, i) => {
      poseMotion(m, p.at[0]!, p.motion, at, 0, 0);
      expect(m.equals(still[i]!)).toBe(true);
    });
  });
});

describe('webs and the rollers that carry them', () => {
  const surface = (type: ModelType, variant: string, y: number, r: number) => {
    const part = machineModel(type, variant).moving.find(
      (p) => p.motion.kind === 'spin' && p.at.some((a) => Math.abs(a[1] - y) < 1e-6),
    )!;
    return Math.abs((part.motion as { speed: number }).speed) * r;
  };

  it('turn the rollers as fast as the web is drawn moving, on every line', () => {
    for (const v of ['COL', 'MET', 'VIS']) {
      expect(surface('chainAssembly', v, 1.8, 0.45)).toBeCloseTo(WEB_SPEED.chain, 9);
      expect(surface('chainAssembly', v, 1.17, 0.066)).toBeCloseTo(WEB_SPEED.chain, 9);
    }
    expect(surface('dryer', '', 1.22, 0.075)).toBeCloseTo(WEB_SPEED.tape, 9);
    expect(surface('inspection', '', 1.5, 0.29)).toBeCloseTo(WEB_SPEED.tape, 9);
    expect(surface('inspection', '', 1.1, 0.056)).toBeCloseTo(WEB_SPEED.tape, 9);
    // One speed for tape and chain: what leaves one machine is the speed the next is drawn taking it.
    expect(WEB_SPEED.tape).toBe(WEB_SPEED.chain);
  });
});
