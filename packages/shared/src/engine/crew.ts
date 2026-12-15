/**
 * The people of the visual simulation (see people.ts). Each goes through the same round over and over. They note in the
 * timetable of the vehicles where they are going to be, and when: nobody sets off before the whole way is free, so
 * people and vehicles never meet, and never wait for each other in a ring. People wait at the kerb, not on a crossing,
 * and vehicles make way for them if they can.
 */
import {
  activityAt,
  boxStart,
  FLEET,
  floorOrigin,
  onCrossing,
  PEOPLE,
  PERSON_BODY,
  PERSON_R,
  personById,
  type PersonDef,
  type PersonLive,
  type PersonStep,
  personStepAt,
  pose,
  spotAt,
  stepPose,
  WALK_SPEED,
  walkRoute,
  wrapAngle,
} from '../index';
import type { Fleet } from './fleet';
import type { CrewRt, FlowRt, PersonRt } from './state';
import {
  along,
  EVER,
  type Knot,
  lengthOf,
  newSpot,
  type Pose,
  schedule,
  type Slot,
  thin,
  timesAt,
  Timetable,
} from './traffic';

/** Minutes before somebody is done with one thing at which the next one is planned: vehicles take it into account. */
const AHEAD_MIN = 0.4;
/** Minutes on either side for which the floor under somebody is held. */
const GAP = 0.05;
/** Distance between the points of a way that are looked at, in metres. */
const MARK = 0.5;
/** Radians a minute when turning on the spot, about two and a half a second, and the time it takes to move the feet. */
const TURN = 40;
const TURN_MIN = 0.012;
/** Minutes of waiting at the kerb from which vehicles are asked to make way. */
const PATIENCE_MIN = 0.1;
/** How much later than at once, if they cannot. */
const LATER_MIN = [0, 0.15, 0.3, 0.5, 0.8, 1.2];
/** Minutes until another try when there is no way. */
const RETRY_MIN = 0.5;
/** Air in front of somebody who waits at the kerb. */
const KERB = 0.35;

/** Minutes before and after the time of a message for which steps are sent along with it. */
const NEARBY = 0.04;

/** A floor with nobody else on it. */
const nobody = new Timetable();

const levelOf = (y: number) => (y > 4 ? 2 : 1);
const round = (n: number) => Math.round(n * 1000) / 1000;
/** Evenly spread between 0 and 1, and always the same. */
function chance(a: number, b: number): number {
  let h = Math.imul(a * 374761393 + b * 668265263 + 1274126177, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const newCrew = (): CrewRt => ({
  people: PEOPLE.map((def, i): PersonRt => {
    // Not all of them begin at the same point of their rounds, but none of them in the middle of carrying something.
    const n = def.round.length;
    let k = Math.floor(chance(i, 7) * n);
    while (def.round.slice(0, k + 1).filter((t) => t.do === 'PICK').length !== puts(def, k)) k = (k + 1) % n;
    const task = def.round[k]!;
    const { at, heading } = spotAt(def.floorId, task.spot);
    const start = boxStart(def);
    const last = def.round.slice(0, k + 1).findLast((t) => t.do === 'PLACE');
    const box = last?.spot ?? start;
    return {
      id: def.id,
      tasks: k,
      box,
      steps: [
        {
          kind: 'rest',
          at,
          heading,
          t0: 0,
          t1: 0.2 + chance(i, 3) * task.min,
          do: task.do === 'PLACE' ? 'IDLE' : task.do,
          spot: task.spot,
          ...(start && { box }),
        },
      ],
    };
  }),
  crossed: 0,
  yielded: 0,
  longest: 0,
  stayed: 0,
});
const puts = (def: PersonDef, k: number) => def.round.slice(0, k + 1).filter((t) => t.do === 'PLACE').length;

interface Mark {
  s: number;
  x: number;
  z: number;
  level: number;
  crossing: boolean;
}
const known = new WeakMap<readonly unknown[], Mark[]>();
/** Points of a way, with one just before each crossing. */
function marksOf(path: ReturnType<typeof walkRoute>, def: PersonDef, origin: [number, number]): Mark[] {
  let out = known.get(path);
  if (out) return out;
  const spot = newSpot();
  const len = lengthOf(path);
  const at = (s: number): Mark => {
    const p = along(path, s, spot);
    const crossing = onCrossing(def.floorId, p.x - origin[0], p.z - origin[1], KERB);
    return { s, x: p.x, z: p.z, level: levelOf(p.y), crossing };
  };
  out = [at(0)];
  const fine = 0.05;
  let last = out[0]!;
  for (let k = 1; k * fine < len; k++) {
    const m = at(k * fine);
    const kerb = !m.crossing && at(Math.min(len, (k + 1) * fine)).crossing;
    if (m.s - last.s >= MARK - 1e-9 || kerb) out.push((last = m));
  }
  out.push({ ...at(len), crossing: false });
  known.set(path, out);
  return out;
}

export class Crew {
  constructor(
    private readonly s: CrewRt,
    private readonly flow: FlowRt,
    private readonly fleet: Fleet,
  ) {}

  /** Their places in the timetable come after those of the vehicles. */
  private index(p: PersonRt): number {
    return FLEET.length + this.s.people.indexOf(p);
  }

  /** Notes in the timetable where everybody is going to be. */
  holdAll(): void {
    for (const p of this.s.people) this.hold(p);
  }
  private hold(p: PersonRt): void {
    this.fleet.timetable.set(this.index(p), this.slots(p, p.steps));
  }

  private slots(p: PersonRt, steps: readonly PersonStep[]): Slot[] {
    const def = personById.get(p.id)!;
    const out: Slot[] = [];
    steps.forEach((step, k) => {
      const until = steps[k + 1] ? step.t1 : EVER;
      if (step.kind !== 'drive') {
        const [x, y, z] = step.at;
        const from = k === 0 ? -EVER : step.t0 - GAP;
        out.push({ level: levelOf(y), x0: x, z0: z, x1: x, z1: z, r: PERSON_R, from, to: until + GAP });
        return;
      }
      const marks = marksOf(step.path, def, this.origin(def));
      const times = marks.map((m) => timesAt(step.knots, m.s));
      marks.forEach((m, i) => {
        const [a, b] = [marks[i - 1], marks[i + 1]];
        out.push({
          ...this.around(a, m, b),
          from: (i > 0 ? (times[i - 1]![1] + times[i]![0]) / 2 : step.t0) - GAP,
          to: (b ? (times[i]![1] + times[i + 1]![0]) / 2 : step.t1) + GAP,
        });
      });
    });
    return out;
  }
  /** The floor somebody needs between half way from the point before and half way to the next one. */
  private around(a: Mark | undefined, m: Mark, b: Mark | undefined) {
    const [p, q] = [a ?? m, b ?? m];
    return {
      level: m.level,
      x0: (p.x + m.x) / 2,
      z0: (p.z + m.z) / 2,
      x1: (q.x + m.x) / 2,
      z1: (q.z + m.z) / 2,
      r: PERSON_R,
    };
  }
  private origin(def: PersonDef): [number, number] {
    const [x, , z] = floorOrigin(def.floorId);
    return [x, z];
  }

  /** Plans what comes next for everybody who is soon done. Called before anything moves. */
  step(): void {
    const now = this.flow.clock;
    const from = this.fleet.window.from;
    for (const p of this.s.people) {
      const gone = p.steps.findIndex((x) => x.t1 >= from - 0.05);
      if (gone > 0) p.steps.splice(0, gone);
      else if (gone < 0) p.steps.splice(0, p.steps.length - 1);
      if (p.steps.at(-1)!.t1 - now < AHEAD_MIN) this.next(p);
    }
  }

  private next(p: PersonRt): void {
    const def = personById.get(p.id)!;
    const i = this.index(p);
    const last = p.steps.at(-1)!;
    if (last.kind !== 'rest') throw new Error(`${p.id} stopped on the way`);
    const task = def.round[(p.tasks + 1) % def.round.length]!;
    const boxed = boxStart(def) !== null;
    const box = boxed ? { box: p.box } : {};
    // It cannot begin in the past.
    if (last.t1 < this.flow.clock) last.t1 = this.flow.clock;
    const start = last.t1;
    const min = task.min * (0.8 + 0.4 * chance(i, p.tasks));
    const stay = (t0: number, minutes: number): PersonStep => ({
      kind: 'rest',
      at: last.at,
      heading: last.heading,
      t0,
      t1: t0 + minutes,
      do: 'IDLE',
      spot: last.spot,
      ...box,
    });
    if (task.spot === last.spot) {
      p.steps.push({ ...stay(start, min), do: task.do } as PersonStep);
    } else {
      const path = walkRoute(def.floorId, last.spot, task.spot);
      const marks = marksOf(path, def, this.origin(def));
      const end = spotAt(def.floorId, task.spot);
      const [a, z] = [path[0]!, path.at(-1)!];
      // The way somebody faces as they are drawn, which a corner right at the end of the way does not change at once.
      const facing = (s: number) => pose(path, s, PERSON_BODY.axle, newSpot()).heading;
      const out = facing(0);
      const into = facing(lengthOf(path));
      const turning = (u: number, v: number) => {
        const by = Math.abs(wrapAngle(v - u));
        return by < 0.02 ? 0 : TURN_MIN + by / TURN;
      };
      const off = turning(last.heading, out);
      const on = turning(into, end.heading);
      const { ramp } = PERSON_BODY;
      const poses = marks.map((m, k): Pose => {
        const next = marks[k + 1];
        const minutes = next
          ? (next.s - m.s) / WALK_SPEED + (k === 0 ? off + ramp : 0) + (k === marks.length - 2 ? ramp : 0)
          : 0;
        // Nobody stops on a crossing.
        return { areas: [this.around(marks[k - 1], m, next)], next: minutes, pass: m.crossing };
      });
      const table = this.fleet.timetable;
      const plan = (times: { arrive: number[]; leave: number[] }): PersonStep[] => {
        const t0 = times.leave[0]!;
        const t1 = times.arrive[marks.length - 1]!;
        const knots: Knot[] = [];
        marks.forEach((m, k) => {
          const [came, left] = [times.arrive[k]!, times.leave[k]!];
          if (k > 0) knots.push([came - (k === marks.length - 1 ? ramp : 0), m.s]);
          if (k < marks.length - 1 && (k === 0 || left > came + 1e-6))
            knots.push([left + (k === 0 ? off + ramp : 0), m.s]);
        });
        const turn = (at: typeof a, from: number, to: number, t: number, minutes: number): PersonStep[] =>
          minutes > 0.001 ? [{ kind: 'turn', at, heading: from, to, t0: t, t1: t + minutes, ...box }] : [];
        return [
          ...(t0 > start + 1e-6 ? [stay(start, t0 - start)] : []),
          ...turn(a, last.heading, out, t0, off),
          { kind: 'drive', path, knots: thin(knots), t0: t0 + off, t1, ...box },
          ...turn(z, into, end.heading, t1, on),
          {
            kind: 'rest',
            at: end.at,
            heading: end.heading,
            t0: t1 + on,
            t1: t1 + on + min,
            do: task.do,
            spot: task.spot,
            ...box,
          },
        ];
      };
      const times = schedule(table, i, poses, start, GAP);
      const kerbs = marks.flatMap((m, k) => (!m.crossing && marks[k + 1]?.crossing ? [k] : []));
      const wait = (t: typeof times) =>
        t ? Math.max(0, ...kerbs.map((k) => t.leave[k]! - (k === 0 ? start : t.arrive[k]!))) : EVER;
      let steps = times && plan(times);
      let waits = wait(times);
      if (times && waits > PATIENCE_MIN) {
        // Straight on, as if nobody else were there, or else a little later: vehicles may be too close to stop.
        const held = kerbs.find(
          (k) => times.leave[k]! - (k === 0 ? start : times.arrive[k]!) > PATIENCE_MIN,
        )!;
        for (const later of LATER_MIN) {
          if (later > waits - PATIENCE_MIN) break;
          const closed: [number, number][] = [[-EVER, (held === 0 ? start : times.arrive[held]!) + later]];
          const asked = poses.map((q, k) => (k === held + 1 ? { ...q, closed } : q));
          const sooner = plan(schedule(nobody, i, asked, start, GAP)!);
          if (!this.fleet.giveWay(i, this.slots(p, [...p.steps, ...sooner]))) continue;
          steps = sooner;
          waits = later;
          this.s.yielded++;
          break;
        }
      }
      if (!steps) {
        this.s.stayed++;
        p.steps.push(stay(start, RETRY_MIN));
        this.hold(p);
        return;
      }
      if (kerbs.length > 0) {
        this.s.crossed += kerbs.length;
        this.s.longest = Math.max(this.s.longest, waits);
      }
      p.steps.push(...steps);
    }
    p.tasks++;
    if (task.do === 'PICK') p.box = null;
    if (task.do === 'PLACE') p.box = task.spot;
    this.hold(p);
  }

  live(): PersonLive[] {
    const { from, to } = this.fleet.window;
    return this.s.people.map((p) => {
      const def = personById.get(p.id)!;
      const step = personStepAt(p.steps, to)!;
      const at = stepPose(step, to, PERSON_BODY, newSpot());
      return {
        id: p.id,
        departmentId: def.departmentId,
        floorId: def.floorId,
        // With what came just before and comes right after: people go over from one thing into the next.
        steps: p.steps.filter(
          (x, k) => (x.t1 >= from - NEARBY || k === p.steps.length - 1) && x.t0 <= to + NEARBY,
        ),
        ...activityAt(step, to),
        position: [round(at.x), round(at.y), round(at.z)],
        heading: round(at.heading),
      };
    });
  }
}
