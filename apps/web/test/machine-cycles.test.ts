// @vitest-environment jsdom
import { MACHINES, type MachineStatus } from '@twin/shared';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Part, V3 } from '../src/scene/kit';
import { type Drive, followJob, newDrive } from '../src/scene/machines/drive';
import { DYE } from '../src/scene/machines/dyeing';
import { machineModel, type ModelType, portsOf, variantOf } from '../src/scene/machines/index';
import { machineCycles, poseMotion, rejectClock } from '../src/scene/machines/MachineBatch';
import { keyPose, type KeyPose, PRESS, rollerSpeed } from '../src/scene/machines/motion';
import { FORM, MARK, markPath, SORT } from '../src/scene/machines/packing';
import { type CyclePhase, PHASE_LABEL, phaseAt, phasesOf } from '../src/scene/machines/phases';
import {
  advanceWatch,
  countRejects,
  newWatch,
  passes,
  REJECT_UNIT,
  rejectedToday,
} from '../src/scene/machines/quality';
import { HOIST, hoistRound, INSPECT, PLACES } from '../src/scene/machines/slider';
import { type KeyedMotion, lengthOf, type MachineModel, type MovingPart } from '../src/scene/machines/types';
import { inOneDraw } from '../src/scene/materials/solid';
import { solidKind, WEB_SPEED } from '../src/scene/materials/surfaces';
import { useLive } from '../src/store/live';

type Keyed = MovingPart & { motion: KeyedMotion };
const modelOf = (type: string, variant = '') => machineModel(type as ModelType, variant, 1);
const keyedParts = (m: MachineModel) => m.moving.filter((p): p is Keyed => p.motion.kind === 'keys');
const at = (part: Keyed, p: number): KeyPose =>
  keyPose(part.motion.keys, p, { at: [0, 0, 0], angle: 0, show: true });
const PHASES = Array.from({ length: 401 }, (_, i) => i / 400);
const kinds = [
  ...new Map(
    MACHINES.filter((m) => m.type !== 'asrs').map((m) => [`${m.type}:${variantOf(m)}`, m] as const),
  ).entries(),
].map(([name, def]) => ({ name, def, model: modelOf(def.type, variantOf(def)) }));

/** Something that comes into view or goes out of it, at share `t` of the cycle. */
interface Change {
  what: string;
  comes: boolean;
  t: number;
  /** Middle of the piece and the room it takes, in the frame of the machine. */
  p: THREE.Vector3;
  box: THREE.Box3;
}

const boundsOf = (parts: Part[]) =>
  parts.reduce((box, p) => box.union(p.geometry.boundingBox!), new THREE.Box3());

/** All appearances and disappearances of goods in a cycle, and at the change from one to the next. */
function changesOf(model: MachineModel): Change[] {
  const out: Change[] = [];
  const add = (what: string, comes: boolean, t: number, box: THREE.Box3) =>
    out.push({ what, comes, t, box, p: box.getCenter(new THREE.Vector3()) });
  const m = new THREE.Matrix4();
  model.moving.forEach((part, i) => {
    const { motion } = part;
    if (!part.material || (motion.kind !== 'keys' && motion.kind !== 'track')) return;
    const bounds = boundsOf(part.parts);
    for (const pivot of part.at) {
      const where = (p: number) => {
        poseMotion(m, pivot, motion, 0, 0, p * ((motion.kind === 'keys' && motion.period) || 1));
        return m.elements[0] === 0 && m.elements[5] === 0 ? null : bounds.clone().applyMatrix4(m);
      };
      const times = [...Array.from({ length: 1000 }, (_, k) => k / 1000), 1 - 1e-9];
      const places = times.map(where);
      for (let k = 1; k < times.length; k++) {
        const [a, b] = [places[k - 1], places[k]];
        if (!!a !== !!b) add(`part ${i}`, !!b, times[k]!, (b ?? a)!);
      }
      const [first, last] = [places[0], places.at(-1)];
      if (first && last && first.min.distanceTo(last.min) + first.max.distanceTo(last.max) < 0.005) continue;
      if (last) add(`part ${i}`, false, 1, last);
      if (first) add(`part ${i}`, true, 1, first);
    }
  });
  model.flows.forEach((f, i) => {
    if (f.marks) return;
    const end = (v: V3) => boundsOf(f.parts).translate(new THREE.Vector3(...v));
    add(`flow ${i}`, true, 1, end(f.path[0]!));
    add(`flow ${i}`, false, 1, end(f.path.at(-1)!));
  });
  return out;
}

/**
 * Those that are not handed over. Goods are handed over when one drawing of them goes and another comes at the same
 * moment, in the same place; either may hold more than these goods, such as a carton with the label that was set on it.
 */
function unmatched(changes: Change[]): Change[] {
  const holds = (a: Change, b: Change) => a.box.clone().expandByScalar(0.08).containsBox(b.box);
  return changes.filter(
    (c) =>
      !changes.some(
        (o) =>
          o.comes !== c.comes &&
          Math.abs(((o.t - c.t + 1.5) % 1) - 0.5) < 0.0021 &&
          (holds(o, c) || holds(c, o)),
      ),
  );
}

/**
 * Places where goods may come into view or go out of it, because they are inside something there: a chute, a hood, a
 * bin with a heap like them, the mouth of a feeder. From, to; in the frame of the machine.
 */
type Box = readonly [V3, V3];
const inside = (b: Box, p: THREE.Vector3) =>
  [p.x, p.y, p.z].every((v, i) => v >= b[0][i]! - 1e-6 && v <= b[1][i]! + 1e-6);
const HIDDEN: Record<string, Box[]> = {
  // furnace; bin at the end of the belt
  'materialPrep:': [
    [
      [-1, 0.8, -0.7],
      [1, 1.9, 0.4],
    ],
    [
      [1.45, 0.08, 0.97],
      [1.81, 0.5, 1.43],
    ],
  ],
  // die, scrap chopper; bin
  'formingPress:': [
    [
      [-0.3, 1.02, -0.45],
      [0.6, 1.3, 0.35],
    ],
    [
      [1.2, 0.95, -0.35],
      [1.5, 1.45, 0.25],
    ],
    [
      [1.32, 0, 1.16],
      [1.66, 0.5, 1.56],
    ],
  ],
  // the barrels themselves, filled and emptied through their openings; the hopper
  'surfaceLine:': [
    [
      [-3, 0.9, -0.6],
      [2.8, 1.65, 0.7],
    ],
    [
      [-3.6, 1.9, -0.4],
      [-2.9, 2.4, 0.5],
    ],
    [
      [2.1, 0.26, -0.4],
      [2.7, 0.6, 0.5],
    ],
  ],
  // bowls; tote
  'rotaryAssembly:': [
    [
      [0.8, 1.3, -1.6],
      [1.6, 1.75, -0.8],
    ],
    [
      [-1.6, 1.3, -1.6],
      [-0.8, 1.75, -0.8],
    ],
    [
      [-1.6, 1.3, 0.8],
      [-0.8, 1.75, 1.6],
    ],
    [
      [1.85, 0.85, 0.95],
      [2.15, 1.1, 1.45],
    ],
  ],
  // bowl; the two bins
  'inspection:SLD': [
    [
      [-1.8, 1.3, -0.45],
      [-0.8, 1.75, 0.45],
    ],
    [
      [0.6, 0.98, 0.5],
      [2, 1.2, 1.2],
    ],
    [
      [0.6, 0.98, -1.2],
      [2, 1.2, -0.3],
    ],
  ],
  // inside the store, the vessel, the box
  'dyeing:': [
    [
      [0.6, 0.7, -2.06],
      [2.5, 2.3, -1.07],
    ],
    [
      [-2, 1, -1],
      [0.5, 2.4, 0.6],
    ],
    [
      [0.7, 0.1, 1.1],
      [2.4, 0.92, 2.04],
    ],
  ],
  // hood of the chain feeder; magazine under the head; end of the belt
  'finishing:': [
    [
      [-2.1, 0.95, 0.2],
      [-1.4, 1.3, 0.7],
    ],
    [
      [-0.6, 1.1, 0.3],
      [-0.3, 1.3, 0.6],
    ],
    [
      [2.2, 0.4, 0.2],
      [2.5, 0.8, 0.7],
    ],
  ],
  // stack of blanks; hood of the bag belt; gripper; hood at the way out
  'packer:': [
    [
      [-2.6, 1.3, -1.8],
      [-1.2, 1.9, 0],
    ],
    [
      [-2.35, 1, -1.1],
      [-1.9, 1.35, -0.6],
    ],
    [
      [1.9, 0.7, 0.1],
      [2.6, 1.3, 1],
    ],
  ],
  // hoods; the tamp, on which the printer lays the next label
  'labeler:': [
    [
      [-2.15, 0.7, 0.05],
      [-1.45, 1.3, 0.85],
    ],
    [
      [1.45, 0.7, 0.05],
      [2.15, 1.3, 0.85],
    ],
    [
      [-0.2, 1.3, 0.3],
      [0.2, 1.5, 0.6],
    ],
  ],
  // suction pipe, from the sack to the dome
  'pelletFeeder:': [
    [
      [-1.3, 0.8, 1.2],
      [-1, 1.2, 1.5],
    ],
    [
      [0, 3.6, 0],
      [0.8, 4.4, 0.6],
    ],
  ],
  // trimming knife; its box
  'chainAssembly:VIS': [
    [
      [-0.6, 0.9, 0.5],
      [-0.1, 1.2, 1],
    ],
    [
      [-0.6, 0.3, 1],
      [-0.1, 0.65, 1.4],
    ],
  ],
};
const sorterPlaces: Box[] = [
  // spouts of the feeder; the bins, on the piece that came last
  [
    [-3.2, 1.32, -0.9],
    [-1.8, 1.8, -0.3],
  ],
  [
    [-2.2, 0.38, 0.6],
    [2.6, 0.57, 1.36],
  ],
];
HIDDEN['sorter:SLD'] = sorterPlaces;
HIDDEN['sorter:PCK'] = sorterPlaces;

describe('goods are never created or lost in view', () => {
  it.each(kinds)(
    '$name: what comes into view is handed over, or comes out of something',
    ({ name, model }) => {
      const gated = new Set(model.moving.flatMap((m, i) => (m.gate ? [`part ${i}`] : [])));
      for (const c of unmatched(changesOf(model))) {
        const ok = (HIDDEN[name] ?? []).some((b) => inside(b, c.p));
        // Parts that depend on an inspection take over from each other by what was rejected: see below.
        if (!ok && gated.has(c.what) && c.t === 1) continue;
        expect(
          ok,
          `${c.what} ${c.comes ? 'appears' : 'vanishes'} at ${c.p.toArray().map((v) => v.toFixed(2))}`,
        ).toBe(true);
      }
    },
  );
});

describe('dyeing: from one batch to the next', () => {
  const model = modelOf('dyeing');
  const beams = keyedParts(model).filter((p) => p.material);
  const [next, dyed] = beams as [Keyed, Keyed];
  const t = DYE.at;
  /** The stations, as offsets from the beam inside the vessel. */
  const dx = DYE.outside - DYE.inside;
  const lane = (i: 0 | 1 | 2): V3 => [dx, 0, DYE.lanes[i] - DYE.z];

  it('a beam is always in one place, and only in one', () => {
    // two beams are in the machine, never at the same place
    for (const p of PHASES) {
      const [a, b] = [at(next, p), at(dyed, p)];
      if (a.show && b.show) {
        const gap = Math.hypot(a.at[1] - b.at[1], a.at[2] - b.at[2]);
        if (Math.abs(a.at[0] - b.at[0]) < DYE.length) expect(gap, `${p}`).toBeGreaterThan(2 * DYE.beam);
      }
    }
  });

  it('goes by way of every station: store, axis, vessel, axis, rack, and box in the next job', () => {
    expect(at(next, 0).at).toEqual(lane(0));
    expect(at(next, t.push[0]).at).toEqual(lane(1));
    expect(at(next, t.push[1]).at).toEqual([0, 0, 0]);
    expect(at(dyed, t.pull[0]).at).toEqual([0, 0, 0]);
    expect(at(dyed, t.pull[1]).at).toEqual(lane(1));
    expect(at(dyed, 1).at).toEqual(lane(2));
    expect(at(dyed, 0).at).toEqual(lane(2));
    expect(at(dyed, t.roll[1]).at[2]).toBeCloseTo(DYE.box - DYE.z, 9);
    expect(DYE.y + at(dyed, t.lower[1]).at[1]).toBeCloseTo(DYE.boxY, 9);
  });

  it('leaves its stand only when the trolley has lifted it off, and lands before the trolley goes', () => {
    for (const p of PHASES) {
      const b = at(next, p);
      const across = b.at[2] - (DYE.lanes[0] - DYE.z);
      if (b.show && b.at[0] === dx && across > 1e-6 && b.at[2] < -1e-6)
        expect(b.at[1]).toBeCloseTo(DYE.lift, 9);
      const d = at(dyed, p);
      const out = p > t.out[0] && d.at[2] > 1e-6 && d.at[2] < DYE.lanes[2] - DYE.z - 1e-6;
      if (out) expect(d.at[1]).toBeCloseTo(DYE.lift, 9);
    }
    expect(at(dyed, t.back[0]).at[1]).toBe(0);
  });

  it('rolls along the rack without slipping', () => {
    const rolled = (DYE.box - DYE.lanes[2]) / DYE.stub;
    for (const p of PHASES.filter((p) => p <= t.lower[0])) {
      const d = at(dyed, p);
      expect(d.angle).toBeCloseTo((d.at[2] - (DYE.lanes[2] - DYE.z)) / DYE.stub, 6);
    }
    expect(at(dyed, t.roll[1]).angle).toBeCloseTo(rolled, 9);
  });

  it('opens a way through before a beam goes there', () => {
    const shutters = keyedParts(model).filter(
      (k) => !k.material && k.at[0]![2] < -1 && at(k, t.cross[0]).at[1] > 0.3,
    );
    expect(shutters).toHaveLength(2);
    for (const s of shutters) {
      const open = at(s, t.cross[0]).at[1];
      // open while the beam passes, shut when the job begins and ends
      expect(at(s, (t.cross[0] + t.cross[1]) / 2).at[1]).toBeCloseTo(open, 1);
      expect(at(s, 0).at[1]).toBe(0);
      expect(at(s, 1).at[1]).toBe(0);
      expect(at(s, (t.back[0] + t.back[1]) / 2).at[1]).toBeCloseTo(open, 9);
    }
  });
});

describe('surface line', () => {
  const { carriers, fill, plate, empty } = hoistRound();

  it('a barrel is filled while it stands at the first place, and emptied at the last', () => {
    for (const [stops, i, place] of [
      [fill, 0, 0],
      [plate, 2, 2],
      [empty, 3, 4],
    ] as const) {
      expect(stops).toHaveLength(3);
      for (const [a, b] of stops)
        for (const p of [a, (a + b) / 2, b]) {
          const c = keyPose(carriers[i]!, p, { at: [0, 0, 0], angle: 0, show: true });
          expect(c.at).toEqual([PLACES[place], 0, 0]);
          expect(c.angle).toBeCloseTo(
            keyPose(carriers[i]!, a, { at: [0, 0, 0], angle: 0, show: true }).angle,
            9,
          );
        }
    }
  });

  it('the surface comes on below the bath: a third of the faces at a time, the lowest ones', () => {
    plate.forEach(([a], k) => {
      const turned = keyPose(carriers[2]!, a, { at: [0, 0, 0], angle: 0, show: true }).angle;
      const thirds = turned / ((Math.PI * 2) / 3);
      expect(thirds).toBeCloseTo(Math.round(thirds), 6);
      expect(((Math.round(thirds) % 3) + 3) % 3).toBe((k + 1) % 3);
    });
  });

  it('a load stays in its barrel: it moves and turns with it', () => {
    const parts = keyedParts(modelOf('surfaceLine')).filter((k) => k.motion.period === HOIST.period);
    const loads = parts.filter((k) => k.material && k.at[0]![0] === 0);
    expect(loads).toHaveLength(9);
    for (const l of loads)
      expect(
        carriers.some((c) =>
          PHASES.every((p) => {
            const pose = keyPose(c, p, { at: [0, 0, 0], angle: 0, show: true });
            const mine = at(l, p);
            return mine.angle === pose.angle && mine.at.every((v, i) => v === pose.at[i]);
          }),
        ),
      ).toBe(true);
  });
});

describe('rejects, as counted by the server', () => {
  it('only stages that inspect show rejects', () => {
    for (const { def, model } of kinds)
      if (model.rejects) expect(REJECT_UNIT[def.stageId], def.id).toBeGreaterThan(0);
    expect(
      kinds
        .filter((k) => k.model.rejects)
        .map((k) => k.name)
        .sort(),
    ).toEqual([
      'inspection:COL',
      'inspection:DYE',
      'inspection:MET',
      'inspection:SLD',
      'inspection:VIS',
      'inspection:WVG',
      'sorter:PCK',
    ]);
  });

  it('draws nothing for what was rejected before it was looked at, and one for each unit after', () => {
    const w = newWatch();
    countRejects(w, 400, 20);
    expect(w.due).toBe(0);
    countRejects(w, 419, 20);
    expect(w.due).toBe(0);
    countRejects(w, 420, 20);
    expect(w.due).toBe(1);
    // never owes more than three, and starts afresh on a new day
    countRejects(w, 4000, 20);
    expect(w.due).toBe(3);
    const before = w.due;
    countRejects(w, 0, 20);
    expect(w.due).toBe(before);
    expect(rejectedToday({ goodToday: 90, totalToday: 100 })).toBe(10);
  });

  it('without rejects on the server nothing is ever rejected', () => {
    const w = newWatch();
    for (let i = 0; i < 500; i++) {
      countRejects(w, 60, 20);
      advanceWatch(w, i);
      expect(w.bits).toBe(0);
    }
  });

  it('each reject is drawn once, and is then seen one place further on at every step', () => {
    const w = newWatch();
    advanceWatch(w, 0);
    countRejects(w, 0, 1);
    countRejects(w, 1, 1);
    advanceWatch(w, 1);
    expect(w.bits).toBe(1);
    advanceWatch(w, 1);
    expect(w.bits).toBe(1);
    for (let k = 1; k < 6; k++) {
      advanceWatch(w, 1 + k);
      expect(w.bits).toBe(1 << k);
      expect(passes({ lag: k, bad: true }, w.bits)).toBe(true);
      expect(passes({ lag: k, bad: false }, w.bits)).toBe(false);
      expect(passes({ lag: 0, bad: true }, w.bits)).toBe(false);
    }
  });
});

describe('slider inspection: accepted and rejected ones', () => {
  const model = modelOf('inspection', 'SLD');
  const parts = keyedParts(model);
  const shown = (k: Keyed, bits: number) => !k.gate || passes(k.gate, bits);

  it('the reject pusher acts only for a reject, the accept pusher only when something stands before it', () => {
    const pushers = parts.filter((k) => !k.material && k.gate && at(k, 0.3).at[0] !== 0);
    expect(pushers).toHaveLength(2);
    const reject = pushers.find((k) => k.gate!.bad)!;
    const accept = pushers.find((k) => !k.gate!.bad)!;
    const lag = INSPECT.accept - INSPECT.reject;
    expect(shown(reject, 0)).toBe(false);
    expect(shown(accept, 0)).toBe(true);
    expect(shown(reject, 1)).toBe(true);
    // the reject left at the first station: two places on, the accept pusher stays at rest
    expect(shown(accept, 1 << lag)).toBe(false);
    for (const k of pushers) {
      expect(Math.max(...PHASES.map((p) => Math.hypot(...at(k, p).at)))).toBeLessThanOrEqual(
        INSPECT.push + 1e-9,
      );
      expect(at(k, 1).at).toEqual([0, 0, 0]);
    }
  });

  it('the lamp is only lit for a reject', () => {
    const lamp = parts.find((k) => !k.material && k.gate && at(k, 0.3).at[0] === 0)!;
    expect(lamp.gate).toEqual({ lag: 0, bad: true });
    // At rest, as it is drawn when nothing is rejected, it is out.
    expect([at(lamp, 0).show, at(lamp, 0.3).show, at(lamp, 1).show]).toEqual([false, true, false]);
  });

  it('every slider that goes round is at one place: on the glass, or on one of the two chutes', () => {
    const total = (bits: number) => {
      // pieces drawn at the beginning of a cycle, counted by their vertices
      const one = parts.find((k) => k.material && !k.gate && k.motion.keys.length === 6)!;
      const size = one.parts.reduce((n, p) => n + p.geometry.attributes['position']!.count, 0);
      return (
        parts
          .filter((k) => k.material && k.motion.axis === 'y' && k.at[0]![1] === 0 && shown(k, bits))
          .reduce(
            (n, k) => n + k.parts.reduce((m, p) => m + p.geometry.attributes['position']!.count, 0),
            0,
          ) / size
      );
    };
    // feeder 1, four on the way to the cameras, reject station, one more place, accept chute
    expect(total(0)).toBe(INSPECT.accept + 1);
    // A reject is at the station instead of a good one; later the places after it are empty.
    expect(total(1)).toBe(INSPECT.accept + 1);
    expect(total(2)).toBe(INSPECT.accept);
    expect(total(4)).toBe(INSPECT.accept);
    expect(total(8)).toBe(INSPECT.accept + 1);
  });

  it('a reject goes down its own chute, an accepted one down the other', () => {
    const end = (bad: boolean) => {
      const k = parts.find(
        (x) => x.material && x.gate?.bad === bad && !at(x, 0.6).show && x.motion.keys.length === 6,
      )!;
      return at(k, 0.5).at;
    };
    const [r, a] = [end(true), end(false)];
    expect(Math.hypot(r[0] - a[0], r[2] - a[2])).toBeGreaterThan(0.6);
    expect(r[1]).toBeLessThan(0);
    expect(a[1]).toBeLessThan(0);
  });
});

describe('packing: rejected bags, cartons', () => {
  it('a rejected bag is swept off before the last bin, whose pusher then stays at rest', () => {
    const parts = keyedParts(modelOf('sorter', 'PCK'));
    const arm = parts.find((k) => !k.material && k.gate?.bad)!;
    const last = parts.find((k) => !k.material && k.gate && !k.gate.bad)!;
    expect(passes(arm.gate!, 0)).toBe(false);
    expect(passes(arm.gate!, 1)).toBe(true);
    expect(passes(last.gate!, 1 << last.gate!.lag)).toBe(false);
    expect(arm.at[0]![0]).toBe(SORT.reject.x);
    const angles = PHASES.map((p) => at(arm, p).angle);
    expect(Math.max(...angles)).toBeCloseTo(-SORT.reject.swing[0], 9);
    expect(Math.min(...angles)).toBeCloseTo(-SORT.reject.swing[1], 9);
    expect(at(arm, 1).angle).toBe(at(arm, 0).angle);
  });

  const model = modelOf('packer');
  const sheet = keyedParts(model).filter((k) => k.material);
  const boxOf = (p: number) => {
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const all = new THREE.Box3();
    for (const k of sheet) {
      poseMotion(m, k.at[0]!, k.motion, 0, 0, p);
      for (const part of k.parts) {
        const a = part.geometry.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i++) all.expandByPoint(v.fromBufferAttribute(a, i).applyMatrix4(m));
      }
    }
    return all;
  };

  it('a carton starts as a flat blank, and is folded up on the belt, all sides together', () => {
    expect(sheet).toHaveLength(7);
    const flat = boxOf(0).getSize(new THREE.Vector3());
    expect(flat.y).toBeLessThan(0.05);
    expect(flat.x).toBeGreaterThan(1.1);
    expect(boxOf(FORM.set).getSize(new THREE.Vector3()).y).toBeLessThan(0.05);
    const up = boxOf(FORM.folded).getSize(new THREE.Vector3());
    expect(up.x).toBeCloseTo(0.5, 2);
    expect(up.y).toBeGreaterThan(FORM.side);
  });

  it('never scales it, and it goes on as the open carton that the belt carries', () => {
    const size = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const p of PHASES)
      for (const k of sheet) {
        poseMotion(m, k.at[0]!, k.motion, 0, 0, p);
        for (const v of size.setFromMatrixScale(m).toArray()) expect(v).toBeCloseTo(1, 6);
      }
    const next = model.flows[0]!;
    const open = new THREE.Box3();
    for (const p of next.parts) open.union(p.geometry.boundingBox!);
    open.translate(new THREE.Vector3(...next.path[0]!));
    const end = boxOf(1 - 1e-9);
    expect(end.min.distanceTo(open.min)).toBeLessThan(0.01);
    expect(end.max.distanceTo(open.max)).toBeLessThan(0.01);
  });

  it('the parts stay joined at their creases while they fold', () => {
    const m = new THREE.Matrix4();
    const [side, flap] = [sheet[1]!, sheet[3]!];
    for (const p of PHASES) {
      poseMotion(m, side.at[0]!, side.motion, 0, 0, p);
      const top = new THREE.Vector3(0, FORM.side, 0).applyMatrix4(m);
      poseMotion(m, flap.at[0]!, flap.motion, 0, 0, p);
      expect(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(top)).toBeLessThan(1e-9);
    }
  });
});

describe('web inspection: marks on faults', () => {
  it('the marks run with the web, and the rollers turn with both', () => {
    for (const [variant, surface] of [
      ['WVG', 'tape'],
      ['DYE', 'tape'],
      ['COL', 'chain'],
      ['VIS', 'chain'],
      ['MET', 'chainMetal'],
    ] as const) {
      const model = modelOf('inspection', variant);
      const marks = model.flows.find((f) => f.marks)!;
      // one place per slot: that is the speed of the web
      expect(lengthOf(markPath()) / MARK.places / model.slot!).toBeCloseTo(WEB_SPEED[surface], 9);
      expect(marks.count).toBe(MARK.places);
      const spins = model.moving.flatMap((m) => (m.motion.kind === 'spin' ? [Math.abs(m.motion.speed)] : []));
      expect(spins).toContain(rollerSpeed(WEB_SPEED[surface], 0.29));
      expect(spins).toContain(rollerSpeed(WEB_SPEED[surface], 0.056));
    }
  });

  it('counts places by machine time, so they stop and go with the web', () => {
    const model = modelOf('inspection', 'DYE');
    expect(rejectClock({ jobs: 5, work: 0.5, time: model.slot! * 3 }, model)).toBeCloseTo(3, 9);
    const dial = modelOf('inspection', 'SLD');
    expect(rejectClock({ jobs: 1, work: 0.5, time: 99 }, dial)).toBeCloseTo(1.5 * INSPECT.places, 9);
  });
});

describe('phases of a cycle', () => {
  it('follow each other through the cycle, for every machine that has one', () => {
    for (const { name, model } of kinds) {
      const windows = phasesOf(model);
      if (!windows) continue;
      expect(windows[0]!.from, name).toBe(0);
      for (let i = 1; i < windows.length; i++) expect(windows[i]!.from).toBeGreaterThan(windows[i - 1]!.from);
      for (const w of windows) expect(w.from).toBeLessThan(1);
    }
  });

  it('read the status: a stopped machine is stopped, one without a job waits', () => {
    const windows = phasesOf(modelOf('formingPress'));
    const seen = new Set<CyclePhase>(PHASES.slice(0, -1).map((p) => phaseAt(windows, p, 'RUNNING', true)));
    expect(seen).toEqual(
      new Set([
        'MATERIAL_POSITIONING',
        'PROCESSING',
        'MATERIAL_UNLOADING',
        'CYCLE_COMPLETE',
        'MATERIAL_LOADING',
      ]),
    );
    for (const s of ['FAULT', 'MAINTENANCE', 'OFFLINE'] as MachineStatus[])
      expect(phaseAt(windows, 0.2, s, true)).toBe('STOPPED');
    expect(phaseAt(windows, 0.2, 'RUNNING', false)).toBe('IDLE');
    expect(phaseAt(undefined, 0.2, 'RUNNING', true)).toBe('PROCESSING');
    expect(PHASE_LABEL[phaseAt(windows, (PRESS.start + PRESS.bottom) / 2, 'RUNNING', true)]).toBe(
      'Processing',
    );
  });

  it('dyeing: says what is seen', () => {
    const windows = phasesOf(modelOf('dyeing'));
    const at36 = (p: number) => phaseAt(windows, p, 'RUNNING', true);
    expect(at36(0.05)).toBe('MATERIAL_LOADING');
    expect(at36(DYE.at.push[0] + 0.01)).toBe('MATERIAL_POSITIONING');
    expect(at36(0.45)).toBe('PROCESSING');
    expect(at36(DYE.at.pull[0])).toBe('MATERIAL_UNLOADING');
  });
});

describe('batches in the machine', () => {
  const ID = 'DYE-01';
  let d: Drive;
  let now = 0;
  const set = (
    job: { id: string; batchId: string; progress: number } | null,
    status = 'RUNNING',
    running = true,
  ) =>
    useLive.setState({
      connection: 'open',
      live: {
        running,
        speed: 1,
        machines: { [ID]: { status } },
        flow: { machines: { [ID]: { state: job ? 'PROCESSING' : 'WAITING', job } } },
      } as never,
    });
  const run = (seconds: number, fps = 60) => {
    for (let i = 0; i < seconds * fps; i++) followJob(d, ID, 1 / fps, (now += 1000 / fps));
  };
  beforeEach(() => {
    d = newDrive();
    now = 0;
  });

  it('a batch changes hands once, when the machine as drawn goes on to the next job', () => {
    set({ id: 'J1', batchId: 'A', progress: 0.9 });
    run(0.5);
    expect(d.batch).toBe('A');
    set({ id: 'J2', batchId: 'B', progress: 0.1 });
    const seen: string[] = [];
    for (let i = 0; i < 120; i++) {
      run(1 / 60);
      const now = `${d.last ?? '-'}${d.batch}`;
      if (seen.at(-1) !== now) seen.push(now);
    }
    expect(seen).toEqual(['-A', 'AB']);
    expect(d.jobs).toBe(1);
  });

  it('keeps the last batch in the machine while there is nothing to do', () => {
    set({ id: 'J1', batchId: 'A', progress: 0.9 });
    run(0.5);
    set(null);
    run(3);
    // finished, and drawn as the beam that stands on the rack
    expect(d.last).toBe('A');
    const pose = machineCycles(d, {});
    run(5);
    expect(machineCycles(d, {})).toBe(pose);
    // then the next one goes on from that very pose
    set({ id: 'J2', batchId: 'B', progress: 0 });
    run(0.02);
    expect(machineCycles(d, {})).toBeCloseTo(pose, 6);
    expect([d.last, d.batch]).toEqual(['A', 'B']);
  });

  it.each([0.1, 0.3, 0.5, 0.54])(
    'finishes every job it has begun when messages come every %s s, with or without a gap between jobs',
    (gap) => {
      set({ id: 'J1', batchId: 'A', progress: 0.9 });
      run(gap);
      const drawn = [d.jobs + d.work];
      const message = (job: Parameters<typeof set>[0]) => {
        set(job);
        for (let i = 0; i < gap * 60; i++) {
          run(1 / 60);
          drawn.push(d.jobs + d.work);
        }
      };
      message({ id: 'J2', batchId: 'B', progress: 0.002 });
      message({ id: 'J2', batchId: 'B', progress: 0.05 });
      message({ id: 'J2', batchId: 'B', progress: 0.97 });
      message(null);
      message(null);
      message({ id: 'J3', batchId: 'C', progress: 0.03 });
      for (let i = 0; i < 8; i++) message({ id: 'J3', batchId: 'C', progress: 0.3 });
      for (const [i, v] of drawn.entries()) if (i) expect(v).toBeGreaterThanOrEqual(drawn[i - 1]!);
      run(3);
      expect([d.jobs, d.last, d.batch]).toEqual([2, 'B', 'C']);
      expect(d.work).toBeCloseTo(0.3, 2);
    },
  );

  it.each([
    ['a fault', 'FAULT', true],
    ['a pause', 'RUNNING', false],
  ])('holds a beam in mid air through %s, and goes on with the same one', (_, status, running) => {
    const beam = keyedParts(modelOf('dyeing')).find((k) => k.material)!;
    const mid = (DYE.at.cross[0] + DYE.at.cross[1]) / 2;
    set({ id: 'J1', batchId: 'A', progress: mid });
    run(0.5);
    const held = at(beam, d.work);
    expect(held.at[1]).toBeCloseTo(DYE.lift, 9);
    set({ id: 'J1', batchId: 'A', progress: mid }, status, running);
    run(10);
    expect(at(beam, d.work)).toEqual(held);
    set({ id: 'J1', batchId: 'A', progress: DYE.at.push[0] });
    run(2);
    expect(d.batch).toBe('A');
    expect(d.jobs).toBe(0);
    expect(at(beam, d.work).at[2]).toBeCloseTo(0, 9);
  });
});

describe('solid parts in one draw', () => {
  it('keeps every triangle, and says for each vertex what it is made of', () => {
    for (const { name, model } of kinds) {
      const drawn = inOneDraw(model.fixed);
      const count = (l: Part[]) => l.reduce((n, p) => n + p.geometry.attributes['position']!.count, 0);
      expect(count(drawn), name).toBe(count(model.fixed));
      const solid = drawn.find((p) => p.surface === 'solid')!;
      expect(drawn.some((p) => solidKind(p.surface) >= 0)).toBe(false);
      const kindsSeen = new Set(solid.geometry.attributes['aKind']!.array);
      const expected = model.fixed.map((p) => solidKind(p.surface)).filter((k) => k >= 0);
      expect(kindsSeen).toEqual(new Set(expected));
      // made once, and shared
      expect(inOneDraw(model.fixed)).toBe(drawn);
    }
  });

  it('does not keep the vertices twice, and leaves the parts as they were', () => {
    const model = modelOf('packer');
    const solid = inOneDraw(model.fixed).find((p) => p.surface === 'solid')!;
    const metal = model.fixed.find((p) => p.surface === 'metal')!;
    const a = metal.geometry.attributes['position']!.array as Float32Array;
    expect(a.buffer).toBe((solid.geometry.attributes['position']!.array as Float32Array).buffer);
    const box = new THREE.Box3().setFromBufferAttribute(
      metal.geometry.attributes['position'] as THREE.BufferAttribute,
    );
    expect(box.min.distanceTo(metal.geometry.boundingBox!.min)).toBeLessThan(1e-9);
  });
});

describe('looking in', () => {
  it('the warp beams of a loom are seen from behind, everything else from the front', () => {
    for (const { name, model } of kinds) {
      const { input, output } = portsOf(model);
      expect(!!input.back, name).toBe(name === 'loom:');
      expect(output.back).toBeFalsy();
    }
  });
});
