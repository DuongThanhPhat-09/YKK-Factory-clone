import {
  capacityOf,
  containersFor,
  doorById,
  FLEET,
  fleetById,
  floorHeightOf,
  HANDLING_MIN,
  LIFT_MIN,
  LIFT_TOTAL_MIN,
  LIFTS,
  liftPhases,
  liftRide,
  type LogisticsLive,
  type MotionPiece,
  type MotionStep,
  machineById,
  type Place,
  placeAt,
  planRoute,
  rampOf,
  AXLE,
  slicePath,
  type Point3,
  type RouteOptions,
  RouteError,
  splitLoad,
  type StationLive,
  stopPlace,
  toWorld,
  type VehicleLive,
  VEHICLES,
  vehicleFor,
  YARD,
  checkPath,
  DOOR_SENSE_M,
  DOOR_WIDTH,
  type DoorLive,
  type DoorSensors,
  type DoorZone,
  sensorsAt,
  DOORS,
  clears,
  DOOR_FAULTS,
  type DoorFault,
  DOORWAY_R,
} from '../index';
import type { FlowLedger } from './flow';
import type { DoorRt, EngineState, Goal, LiftRt, StepRt, TransportRt, TripRt, VehicleRt } from './state';
import {
  along,
  type Area,
  distanceAt,
  EVER,
  type Knot,
  lengthOf,
  MARK,
  marksOf,
  newSpot,
  type Pose,
  pose,
  schedule,
  type Slot,
  smoothDistance,
  stretch,
  type Spot,
  thin,
  Timetable,
  timesAt,
  touches,
} from './traffic';

/** Positions are sampled this many times per engine step. */
export const SUBSTEPS = 8;
/** Radians per minute when turning on the spot. */
const PIVOT = 16;
/** Minutes between one vehicle leaving a place and the next one getting there, at least twice this. */
const GAP = 0.02;
/** Air on either side of a vehicle. */
const PAD = 0.05;
/** Air in front and behind, beyond that. */
const LONG = 0;
/** Radians up to which a turn on the spot is looked at as a small one. */
const SMALL_TURN = 0.35;
/** Minutes a vehicle stays where it unloaded, in case there is something else to do. */
const DWELL_MIN = 0.05;
/** Minutes it stays at a time when its destination is full. */
const STAY_MIN = 0.5;
/** Places further on, before a door that went out of service, where a vehicle tries to stop. */
const LATER_TRIES = 8;
/** Vehicles that get free within so many minutes are given the next load already. */
const SOON_MIN = 2;
/** Metres of empty driving worth a minute that a load has been waiting, and worth a machine that stands still for it. */
export const AGE_M = 2.5;
export const URGENT_M = 40;
/** Minutes of waiting after which a better timetable is looked for. */
const HURRY_MIN = 0.25;
const HURRY_TRIES = 1;
/** Minutes stuck before a vehicle moves a little way straight on, and how far it tries. */
const NUDGE_MIN = 3;
const NUDGE_M = [3.5, 2.5, 1.5];
/** Minutes before a vehicle that has no time to collect something is asked again. */
const RETRY_MIN = 1;
/** Minutes of delay for which another way is looked for, and of standing after which that is reported. */
const DETOUR_MIN = 1.5;
const JAM_MIN = 10;
/** Vehicles that make way for one person at a time, and minutes that this may hold up each. */
const WAY_FOR = 3;
const WAY_MIN = 1;
/** Minutes over which lift use and congestion are averaged. */
const WINDOW_MIN = 20;

/** Doorways, as areas of the ground floor: the opening in the wall. Whoever holds one is passing through it. */
const DOORWAYS: Area[] = DOORS.map((d) =>
  d.side === 'south'
    ? { level: 1, x0: d.x - DOOR_WIDTH / 2, z0: d.z, x1: d.x + DOOR_WIDTH / 2, z1: d.z, r: DOORWAY_R }
    : { level: 1, x0: d.x, z0: d.z - DOOR_WIDTH / 2, x1: d.x, z1: d.z + DOOR_WIDTH / 2, r: DOORWAY_R },
);
/** The doorways an area of the floor reaches into, as bits. */
function doorsIn(a: Area): number {
  if (a.level !== 1) return 0;
  let bits = 0;
  for (let i = 0; i < DOORWAYS.length; i++) {
    const w = DOORWAYS[i]!;
    const r = w.r + a.r;
    if (Math.max(a.x0, a.x1) < w.x0 - r || Math.min(a.x0, a.x1) > w.x1 + r) continue;
    if (Math.max(a.z0, a.z1) < w.z0 - r || Math.min(a.z0, a.z1) > w.z1 + r) continue;
    if (touches(w, a)) bits |= 1 << i;
  }
  return bits;
}

export const newDoors = (): DoorRt[] =>
  DOORS.map((d) => ({ id: d.id, open: 0, state: 'CLOSED', fault: null, vehicle: null, passes: [] }));

/** A vehicle going through a door, according to its timetable. */
interface Crossing {
  door: number;
  /** When it is detected and the door asked to open, when it reaches the doorway and when it has left it. */
  sense: number;
  enter: number;
  leave: number;
  /** When it is DOOR_SENSE_M past the doorway, out of reach of the sensors on the other side. */
  gone: number;
  /** Metres along its way of the last point before the doorway. */
  clear: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const zoneOf = (c: Crossing, v: string): DoorZone => ({
  v,
  sense: round4(c.sense),
  enter: round4(c.enter),
  leave: round4(c.leave),
  gone: round4(c.gone),
});
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const placeNow = (v: VehicleRt) => placeAt(v.pos);
const levelOf = (y: number) => (y > 4 ? 2 : 1);
const bay = (id: string): Place => {
  const { floorId, x, z } = fleetById.get(id)!;
  return { floorId, x, z };
};

export const newFleet = (): VehicleRt[] =>
  FLEET.map((f) => ({
    id: f.id,
    pos: toWorld(f),
    heading: -Math.PI / 2,
    speed: 0,
    steps: [],
    trip: null,
    status: 'IDLE',
    note: null,
    waited: 0,
  }));

export const newLifts = (): LiftRt[] =>
  LIFTS.map((l) => ({
    buildingId: l.buildingId,
    y: floorHeightOf(`${l.buildingId}-1`),
    vehicle: null,
    phase: 'IDLE',
    use: 0,
  }));

/** Splits a batch into loads that fit the vehicle. */
export const newTrips = (
  tr: Pick<TransportRt, 'mode'>,
  mat: Parameters<typeof containersFor>[0],
  qty: number,
) =>
  splitLoad(Math.max(1, containersFor(mat, qty)), capacityOf(vehicleFor(tr.mode))).map((n): TripRt => ({
    n,
    vehicle: null,
    state: 'WAITING',
  }));

/** What the timetable needs to know about a vehicle. */
interface Body {
  i: number;
  half: number;
  axle: number;
  /** Half the width, with some air. */
  r: number;
  /** Radius it needs to turn on the spot. */
  turn: number;
  top: number;
  ramp: number;
}

/** Where a vehicle can start something new: what it does until then, and when and where it is then. */
interface Start {
  steps: StepRt[];
  time: number;
  at: Point3;
  heading: number;
  /** It need not stop there. */
  rolling?: boolean;
}

type Task =
  | { kind: 'go'; to: Place; goal: Goal }
  | { kind: 'work'; what: 'LOAD' | 'UNLOAD'; tr: string; goal: Goal }
  | { kind: 'stay'; min: number; goal: Goal };

/** A vehicle that could take a load, and from where. */
interface Candidate {
  v: VehicleRt;
  start: Start;
  floorId: string;
}

type Round = NonNullable<RouteOptions['avoid']>[number];
type WorkRt = Extract<StepRt, { kind: 'work' }>;

interface Ride {
  v: VehicleRt;
  step: Extract<StepRt, { kind: 'lift' }>;
}

/**
 * The vehicles that carry batches. Each follows a timetable that takes it to the load, on to the destination and back
 * to its bay, and that fits with those of all the others (see Timetable). The web app only draws what happens here.
 */
export class Fleet {
  /**
   * What each vehicle did since the last broadcast: the things it did, from when on, and the containers on board as
   * points between which the number changes evenly. Not part of the state.
   */
  private readonly pieces = new Map<
    string,
    { from: number; step: StepRt | null; at: Point3; heading: number }[]
  >();
  private readonly cargo = new Map<string, number[]>();
  private samples = 0;
  /** Simulated time at which the pieces begin, and of the latest sample. */
  private windowFrom = 0;
  private lastSample = 0;
  /** Worked out from the state when needed. */
  private table: Timetable | null = null;
  private readonly bodies = new Map<string, Body>();
  private readonly spot: Spot = newSpot();
  /** How far the last draft got that did not work out. */
  private reached: Place | null = null;
  /** Doors each point of a way reaches into, per way and axle. */
  private readonly doorBits = new WeakMap<readonly Point3[], Map<number, Uint8Array>>();
  private readonly crossed = new WeakMap<StepRt, Crossing[]>();
  /** Crossings of all vehicles that are not over, worked out when timetables change. */
  private crossings: (Crossing & { v: VehicleRt })[] = [];
  /** Vehicles that stand in a doorway, by door. */
  private standing_ = new Map<number, string>();
  /** Door openings since the last broadcast: t, open, ... */
  private readonly doorTrail = new Map<number, number[]>();
  /** Doors vehicles are waiting at, by vehicle. */
  private readonly waitingAt = new Map<string, number>();

  constructor(
    private readonly s: EngineState,
    private readonly flow: FlowLedger,
    private readonly record: boolean,
  ) {
    FLEET.forEach((f, i) => {
      const { size, speed } = VEHICLES[f.type];
      this.bodies.set(f.id, {
        i,
        half: size[0] / 2,
        axle: (size[0] / 2) * AXLE,
        r: size[1] / 2 + PAD,
        turn: Math.hypot(size[0], size[1]) / 2 + 0.02,
        top: speed,
        ramp: rampOf(speed),
      });
    });
  }

  private get all(): VehicleRt[] {
    return this.s.flow.vehicles;
  }
  private get clock(): number {
    return this.s.flow.clock;
  }
  /** History nobody will look at closely: the first plan that works is good enough. */
  private get past(): boolean {
    return this.s.t < this.flow.logFrom;
  }
  private transport(v: VehicleRt): TransportRt {
    return this.s.flow.transports.find((t) => t.id === v.trip!.tr)!;
  }
  private trip(v: VehicleRt): TripRt {
    return this.transport(v).trips[v.trip!.n]!;
  }

  // ---------------------------------------------------------------- who holds which floor, and when

  private get floor(): Timetable {
    if (!this.table) {
      this.table = new Timetable();
      for (const v of this.all) this.hold(v);
      this.flow.crew?.holdAll();
    }
    return this.table;
  }
  /** Where vehicles and people are going to be, and when. People come after the vehicles. */
  get timetable(): Timetable {
    return this.floor;
  }

  /** Notes in the timetable what a vehicle is going to do. */
  private hold(v: VehicleRt): void {
    this.floor.set(this.bodies.get(v.id)!.i, this.slots(v));
  }

  /** The floor under a vehicle. */
  private under(b: Body, x: number, z: number, heading: number, level: number): Area {
    const dx = Math.cos(heading) * (b.half + LONG);
    const dz = Math.sin(heading) * (b.half + LONG);
    return { level, x0: x - dx, z0: z - dz, x1: x + dx, z1: z + dz, r: b.r };
  }

  /**
   * Floor a vehicle sweeps when it turns on the spot. Turned only a little, it needs little more than where it stands
   * before and after; the corners swing out by less than the air around it.
   */
  private pivot(b: Body, [x, y, z]: Point3, from: number, to: number): Area[] {
    const level = levelOf(y);
    if (Math.abs(wrap(to - from)) > SMALL_TURN) return [{ level, x0: x, z0: z, x1: x, z1: z, r: b.turn }];
    return [this.under(b, x, z, from, level), this.under(b, x, z, to, level)];
  }

  /** The way from where a vehicle waits for a lift onto it, or off it. */
  private liftWay(b: Body, path: readonly Point3[], part: 'BOARD' | 'LEAVE'): Area[] {
    const [p, q, c] = part === 'BOARD' ? [path[0]!, path[1]!, path[2]!] : [path[4]!, path[4]!, path[3]!];
    const level = levelOf(p[1]);
    const line = (a: Point3, e: Point3): Area => ({ level, x0: a[0], z0: a[2], x1: e[0], z1: e[2], r: b.r });
    const out = [line(q, c)];
    if (part === 'BOARD') out.push(line(p, q));
    return out;
  }

  /** Everything a vehicle holds, according to its timetable. */
  private slots(v: VehicleRt): Slot[] {
    const b = this.bodies.get(v.id)!;
    const out: Slot[] = [];
    const add = (a: Area, from: number, to: number) => {
      out.push({
        level: a.level,
        x0: a.x0,
        z0: a.z0,
        x1: a.x1,
        z1: a.z1,
        r: a.r,
        from: from - GAP,
        to: to + GAP,
      });
      // One vehicle in a doorway at a time.
      const bits = doorsIn(a);
      for (let d = 0; bits >> d; d++)
        if (bits & (1 << d)) out.push({ ...DOORWAYS[d]!, from: from - GAP, to: to + GAP });
    };
    const rest = (at: Point3, heading: number, from: number, to: number) =>
      add(this.under(b, at[0], at[2], heading, levelOf(at[1])), from, to);
    const first = v.steps[0];
    if (!first) {
      rest(v.pos, v.heading, -EVER, EVER);
      return out;
    }
    const begin = this.startOf(b, first);
    rest(begin.at, begin.heading, -EVER, first.t0);
    v.steps.forEach((step, k) => {
      const until = v.steps[k + 1]?.t0 ?? EVER;
      const end = this.endOf(b, step);
      if (step.kind === 'drive') {
        const s0 = step.knots[0]![1];
        const s1 = step.knots.at(-1)![1];
        const level = levelOf(step.path[0]![1]);
        const marks = marksOf(step.path, b.axle);
        const list = marks.filter((m) => m.s >= s0 - MARK && m.s <= s1 + MARK);
        // Where it waits counts too: the points of a way that was added to another one are not where they were.
        step.knots.forEach(([t, s], i) => {
          const next = step.knots[i + 1];
          if (!next || next[1] - s > 0.01 || next[0] - t < 0.01) return;
          if (list.some((m) => Math.abs(m.s - s) < 1e-6)) return;
          const k = list.findIndex((m) => m.s > s);
          const spot = { ...pose(step.path, s, b.axle, this.spot) };
          list.splice(k < 0 ? list.length : k, 0, { s, spot });
        });
        const times = list.map((m) => timesAt(step.knots, m.s));
        list.forEach((m, i) => {
          const [came, left] = times[i]!;
          const from = i > 0 && m.s > s0 ? (times[i - 1]![1] + came) / 2 : step.t0;
          const to = i < list.length - 1 && m.s < s1 ? (times[i + 1]![0] + left) / 2 : step.t1;
          add(this.under(b, m.spot.x, m.spot.z, m.spot.heading, level), from, to);
        });
        rest(end.at, end.heading, step.t1, until);
      } else if (step.kind === 'turn') {
        for (const a of this.pivot(b, step.at, step.heading, step.to)) add(a, step.t0, step.t1);
        rest(end.at, end.heading, step.t1, until);
      } else if (step.kind === 'lift') {
        // Held for as long as the vehicle is on that part of the way: on until the gate is shut, off from when it opens.
        const ph = liftPhases(step.path);
        for (const a of this.liftWay(b, step.path, 'BOARD')) add(a, step.t0, step.t0 + ph.shut);
        for (const a of this.liftWay(b, step.path, 'LEAVE')) add(a, step.t0 + ph.open, step.t1);
        rest(end.at, end.heading, step.t0 + ph.open, until);
      } else rest(end.at, end.heading, step.t0, until);
    });
    return out;
  }

  private startOf(b: Body, step: StepRt): { at: Point3; heading: number } {
    if (step.kind === 'drive') {
      const p = pose(step.path, step.knots[0]![1], b.axle, this.spot);
      return { at: [p.x, p.y, p.z], heading: p.heading };
    }
    if (step.kind === 'lift') return { at: step.path[0]!, heading: step.heading };
    return { at: step.at, heading: step.heading };
  }

  private endOf(b: Body, step: StepRt): { at: Point3; heading: number } {
    if (step.kind === 'drive') {
      const p = pose(step.path, step.knots.at(-1)![1], b.axle, this.spot);
      return { at: [p.x, p.y, p.z], heading: p.heading };
    }
    if (step.kind === 'lift') return { at: step.path[4]!, heading: this.outward(step.path) };
    return { at: step.at, heading: step.kind === 'turn' ? step.to : step.heading };
  }

  private outward(path: readonly Point3[]): number {
    return Math.atan2(path[4]![2] - path[3]![2], path[4]![0] - path[3]![0]);
  }

  /** What vehicles are going to do with a lift, in order. */
  private rides(buildingId: string): Ride[] {
    return this.all
      .flatMap((u) =>
        u.steps.flatMap((step): Ride[] =>
          step.kind === 'lift' && step.buildingId === buildingId && step.t1 > this.clock
            ? [{ v: u, step }]
            : [],
        ),
      )
      .sort((p, q) => p.step.t0 - q.step.t0);
  }

  // ---------------------------------------------------------------- planning

  /**
   * Where a vehicle can start something new. It finishes what it is about; if it is driving, it stops soon. Or the same
   * at a later time, as planned: what it does until then is part of it.
   */
  private startFor(v: VehicleRt, atOnce = false, now = this.clock): Start {
    const b = this.bodies.get(v.id)!;
    const k = v.steps.findIndex((x) => x.t0 <= now && x.t1 > now + 1e-9);
    const step = v.steps[k];
    if (!step) return { steps: [], time: now, at: v.pos, heading: v.heading };
    const before = now > this.clock ? v.steps.slice(0, k).filter((x) => x.t1 > this.clock) : [];
    const whole: Start = { steps: [...before, step], time: step.t1, ...this.endOf(b, step) };
    if (step.kind !== 'drive') return whole;
    const end = step.knots.at(-1)![1];
    let t = now + 2 * b.ramp;
    let s = distanceAt(step.knots, t);
    // Not in a corner: there, it would be close to something.
    while (!atOnce && s < end - 0.3 && !this.straight(step.path, s, b.axle)) {
      s += 0.25;
      t = timesAt(step.knots, s)[0];
    }
    if (t >= step.t1 - b.ramp || (!atOnce && end - s < 0.3)) return whole;
    const from = step.knots.findLastIndex((k) => k[0] < now - b.ramp);
    const knots: Knot[] = [...step.knots.slice(Math.max(0, from)).filter((k) => k[0] < t), [t, s]];
    const cut: StepRt = { ...step, knots, t1: t + b.ramp };
    return {
      steps: [...before, cut],
      time: t,
      rolling: s - distanceAt(step.knots, now) > 0.5,
      ...this.endOf(b, cut),
    };
  }

  /** Whether a heading is along one of the aisles, which all run along x or z. */
  private square(heading: number): boolean {
    return Math.abs(wrap(heading * 2) - Math.round(wrap(heading * 2) / Math.PI) * Math.PI) < 0.02;
  }

  private straight(path: readonly Point3[], s: number, axle: number): boolean {
    const p = along(path, s, this.spot);
    const [x, z, heading] = [p.x, p.z, p.heading];
    const q = pose(path, s, axle, this.spot);
    return Math.abs(wrap(q.heading - heading)) < 0.01 && Math.hypot(q.x - x, q.z - z) < 0.01;
  }

  /**
   * Finds the way through some tasks, and the times at which it is free. Null if there is no such time; throws a
   * RouteError if there is no way at all.
   */
  private draft(
    v: VehicleRt,
    start: Start,
    tasks: readonly Task[],
    avoid?: readonly Round[],
    goal?: Goal,
    b: Body = this.bodies.get(v.id)!,
  ): StepRt[] | null {
    const poses: Pose[] = [];
    const make: ((t: { arrive: number[]; leave: number[] }) => StepRt[])[] = [];
    let { at, heading } = start;
    let place = placeAt(at);
    const here = (): Area => this.under(b, at[0], at[2], heading, levelOf(at[1]));
    const push = (minutes: number, p: Omit<Pose, 'next'>): number => {
      if (poses.length > 0) poses.at(-1)!.next = minutes;
      return poses.push({ ...p, next: 0 }) - 1;
    };
    push(0, { areas: [{ ...here(), ...(start.rolling && { after: 0.02 }) }] });
    const turn = (to: number, goal: Goal): void => {
      const diff = Math.abs(wrap(to - heading));
      if (diff < 0.02) return;
      const [x, y, z] = at;
      const from = heading;
      const i = push(b.ramp, { areas: this.pivot(b, at, from, to) });
      const minutes = Math.max(0.03, diff / PIVOT);
      make.push(({ leave }) => [
        { kind: 'turn', at: [x, y, z], heading: from, to, t0: leave[i]!, t1: leave[i]! + minutes, goal },
      ]);
      heading = to;
      push(minutes, { areas: [here()] });
    };

    for (const task of tasks) {
      if (task.kind !== 'go') {
        const [p, h, goal] = [at, heading, task.goal];
        const i = push(task.kind === 'stay' ? task.min : HANDLING_MIN, { areas: [here()] });
        const what = task.kind === 'stay' ? ('STAY' as const) : task.what;
        const tr = task.kind === 'work' ? task.tr : undefined;
        make.push(({ arrive, leave }) => [
          { kind: 'work', what, tr, at: p, heading: h, t0: leave[i - 1]!, t1: arrive[i]!, goal },
        ]);
        continue;
      }
      const route = planRoute(place, task.to, this.s.layout, {
        heading,
        avoid: goal && goal !== task.goal ? undefined : avoid,
        closed: this.closedDoors(),
      });
      for (const leg of route.legs) {
        const goal = task.goal;
        if (leg.kind === 'lift') {
          const ph = liftPhases(leg.path);
          const on = ph.shut;
          const id = leg.lift!.buildingId;
          const [y0, y1] = [leg.path[0]![1], leg.path[4]![1]];
          turn(Math.atan2(leg.path[1]![2] - leg.path[0]![2], leg.path[1]![0] - leg.path[0]![0]), goal);
          poses.at(-1)!.areas = [{ ...here(), after: on }];
          const i = push(0, {
            areas: [
              ...this.liftWay(b, leg.path, 'BOARD').map((a) => ({ ...a, before: 0, after: on })),
              ...this.liftWay(b, leg.path, 'LEAVE').map((a) => ({
                ...a,
                before: -ph.open,
                after: LIFT_TOTAL_MIN,
              })),
            ],
            pass: true,
            closed: this.liftTaken(v, id, y0, y1, start.time),
          });
          const h = heading;
          make.push(({ leave }) => [
            {
              kind: 'lift',
              buildingId: id,
              path: leg.path,
              heading: h,
              t0: leave[i]!,
              t1: leave[i]! + LIFT_TOTAL_MIN,
              goal,
            },
          ]);
          at = leg.path[4]!;
          heading = this.outward(leg.path);
          push(LIFT_TOTAL_MIN, { areas: [{ ...here(), before: on }] });
        } else {
          const marks = marksOf(leg.path, b.axle);
          const to = marks[0]!.spot.heading;
          turn(to, goal);
          const level = levelOf(leg.path[0]![1]);
          const i0 = poses.length - 1;
          const off = i0 === 0 && start.rolling ? 0 : b.ramp;
          const speed = this.doorSpeeds(leg.path, b);
          for (let k = 1; k < marks.length; k++) {
            const { s, spot } = marks[k]!;
            const minutes =
              (s - marks[k - 1]!.s) / speed[k]! + (k === 1 ? off : 0) + (k === marks.length - 1 ? b.ramp : 0);
            const a = this.under(b, spot.x, spot.z, spot.heading, level);
            a.before = minutes / 2;
            if (k < marks.length - 1) a.after = (marks[k + 1]!.s - s) / speed[k + 1]! / 2;
            push(minutes, { areas: [a] });
          }
          const i1 = poses.length - 1;
          make.push(({ arrive, leave }) => {
            const knots: Knot[] = [];
            for (let k = i0; k <= i1; k++) {
              const s = marks[k - i0]!.s;
              if (k > i0) knots.push([arrive[k]! - (k === i1 ? b.ramp : 0), s]);
              if (k < i1 && (k === i0 || leave[k]! > arrive[k]! + 1e-6))
                knots.push([leave[k]! + (k === i0 ? off : 0), s]);
            }
            return [
              {
                kind: 'drive',
                path: leg.path,
                knots: thin(knots),
                t0: leave[i0]!,
                t1: arrive[i1]!,
                goal,
                since: start.time,
              },
            ];
          });
          const end = marks.at(-1)!.spot;
          at = leg.path.at(-1)!;
          heading = end.heading;
        }
      }
      place = task.to;
    }
    this.doorways(poses, start, v);
    const reach = { pose: 0 };
    const times = schedule(this.floor, b.i, poses, start.time, GAP, reach);
    const a = poses[reach.pose]!.areas[0]!;
    this.reached = times ? null : placeAt([(a.x0 + a.x1) / 2, a.level > 1 ? 8 : 0.25, (a.z0 + a.z1) / 2]);
    return (
      times &&
      this.join(
        start,
        make.flatMap((f) => f(times)),
      )
    );
  }

  /** What a vehicle is about, and what it does after that. If it is driving and drives on, that is one thing. */
  private join({ steps, rolling }: Start, then: StepRt[]): StepRt[] {
    const a = steps.at(-1);
    const b = then[0];
    if (!rolling || a?.kind !== 'drive' || b?.kind !== 'drive') return [...steps, ...then];
    const s0 = Math.max(0, a.knots[0]![1] - 2);
    const s1 = a.knots.at(-1)![1];
    const path = [...stretch(a.path, s0, s1), ...b.path.slice(1)];
    const shift = lengthOf(path) - lengthOf(b.path);
    const before = a.knots.map(([t, s]): Knot => [t, s - s0]);
    const knots = [...before, ...b.knots.map(([t, s]): Knot => [t, s + shift])].filter(
      (k, i, all) => i === 0 || k[0] > all[i - 1]![0] + 1e-9,
    );
    return [...steps.slice(0, -1), { ...b, path, knots: thin(knots), t0: a.t0 }, ...then.slice(1)];
  }

  /** Times at which a vehicle cannot set off with a lift. */
  private liftTaken(v: VehicleRt, id: string, y0: number, y1: number, now: number): [number, number][] {
    const lift = this.s.flow.lifts.find((l) => l.buildingId === id)!;
    const rise = Math.abs(y1 - y0);
    const rides = this.rides(id).filter((r) => r.v !== v);
    const on = rides.some((r) => r.step.t0 <= this.clock);
    const empty = on ? 0 : (LIFT_MIN * Math.abs(lift.y - y0)) / rise;
    return [
      [-EVER, Math.max(now, this.clock + empty)],
      ...rides.map(({ step: { t0, t1, path } }): [number, number] => [
        t0 - LIFT_TOTAL_MIN - (Math.abs(path[0]![1] - y1) > 0.1 ? LIFT_MIN : 0),
        t1 + (Math.abs(path[4]![1] - y0) > 0.1 ? LIFT_MIN : 0),
      ]),
    ];
  }

  /** The same, with another way if this one means waiting for long. */
  private find(v: VehicleRt, start: Start, tasks: readonly Task[]): StepRt[] | null {
    return this.better(v, start, tasks, this.draft(v, start, tasks));
  }

  private better(
    v: VehicleRt,
    start: Start,
    tasks: readonly Task[],
    steps: StepRt[] | null,
  ): StepRt[] | null {
    if (steps && this.past) return steps;
    const spot = steps && this.worstWait(steps);
    if (steps && !spot) return steps;
    const avoid = spot ? [spot] : this.standing(v);
    if (avoid.length === 0) return steps;
    try {
      const other = this.draft(v, start, tasks, avoid, spot?.goal);
      if (!other || !steps) return other ?? steps;
      const key = (list: StepRt[]) => (list.findLast((x) => x.kind === 'work') ?? list.at(-1)!).t1;
      return key(other) < key(steps) - 0.3 ? other : steps;
    } catch (error) {
      if (!(error instanceof RouteError)) throw error;
      return steps;
    }
  }

  /** Where a vehicle would have to wait for long, other than for a lift or at its destination. */
  private worstWait(steps: readonly StepRt[]): (Round & { goal: Goal }) | null {
    let worst = DETOUR_MIN;
    let found: (Round & { goal: Goal }) | null = null;
    for (const step of steps) {
      if (step.kind !== 'drive' || step.t1 < this.clock) continue;
      const end = step.knots.at(-1)![1];
      step.knots.forEach((k, i) => {
        const prev = step.knots[i - 1];
        if (!prev || k[1] - prev[1] > 0.01 || k[0] - prev[0] < worst || end - k[1] < 6 || k[1] < 1) return;
        worst = k[0] - prev[0];
        const p = along(step.path, k[1] + 2.5, this.spot);
        found = { x: p.x, z: p.z, r: 0.8, level: levelOf(p.y), goal: step.goal };
      });
    }
    return found;
  }

  /** Vehicles that stand where they do not belong, as something to drive around. */
  private standing(v: VehicleRt): Round[] {
    return this.all.flatMap((u) => {
      if (u === v || (u.steps.length > 0 && u.steps.at(-1)!.goal === 'HOME') || this.atHome(u)) return [];
      const [x, y, z] = u.steps.length > 0 ? this.endOf(this.bodies.get(u.id)!, u.steps.at(-1)!).at : u.pos;
      if (Math.hypot(x - v.pos[0], z - v.pos[2]) < 1.5) return [];
      return [{ x, z, r: this.bodies.get(u.id)!.half + this.bodies.get(v.id)!.r + 0.1, level: levelOf(y) }];
    });
  }

  private commit(v: VehicleRt, steps: StepRt[]): void {
    v.steps = steps;
    delete v.blocked;
    this.hold(v);
  }

  /** What is left to do of the trip of a vehicle. */
  private tasks(v: VehicleRt, tr: TransportRt, loaded: boolean): Task[] {
    const source = stopPlace(tr.from, 'out', this.s.layout);
    const dest = stopPlace(tr.to, 'in', this.s.layout);
    return [
      ...(loaded
        ? []
        : ([
            { kind: 'go', to: source, goal: 'SOURCE' },
            { kind: 'work', what: 'LOAD', tr: tr.id, goal: 'SOURCE' },
          ] as const)),
      { kind: 'go', to: dest, goal: 'DEST' },
      { kind: 'work', what: 'UNLOAD', tr: tr.id, goal: 'DEST' },
      { kind: 'stay', min: DWELL_MIN, goal: 'HOME' },
      ...this.homeTasks(v),
    ];
  }
  private homeTasks(v: VehicleRt): Task[] {
    return [{ kind: 'go', to: bay(v.id), goal: 'HOME' }];
  }

  // ---------------------------------------------------------------- step

  step(dt: number, pace: number): void {
    const f = this.s.flow;
    if (this.pieces.size === 0) {
      this.lastSample = this.clock;
      // Before anything moves: a message has to go on from the step, and the door opening, that the last one ended with.
      if (this.record && !this.past) this.begin(this.clock);
    }
    const busy =
      this.flow.crew !== null ||
      f.transports.length > 0 ||
      this.all.some((v) => v.steps.length > 0 || v.trip || !this.atHome(v));
    if (busy && pace > 0) {
      if (this.s.tick % 8 === 0) this.table?.tidy(this.clock - 1);
      for (const tr of f.transports) tr.urgent = f.waiting[tr.to] !== undefined;
      this.resume();
      this.dispatch();
      this.flow.crew?.step();
      const from = f.clock;
      const rides = f.lifts.map((l) => this.rides(l.buildingId));
      this.plotCrossings();
      for (let k = 1; k <= SUBSTEPS; k++) {
        f.clock = from + (dt * pace * k) / SUBSTEPS;
        for (const v of this.all) this.work(v);
        f.lifts.forEach((l, i) => this.run(l, rides[i]!, (dt * pace) / SUBSTEPS));
        this.runDoors((dt * pace) / SUBSTEPS);
        if (this.record && !this.past) this.sample();
      }
      for (const v of this.all) this.place(v);
    } else {
      if (pace > 0) this.plotCrossings();
      for (let k = 0; k < SUBSTEPS; k++) {
        if (pace > 0) this.runDoors((dt * pace) / SUBSTEPS);
        this.sample();
      }
    }
    for (const v of this.all) this.describe(v, dt, pace);
    for (const tr of f.transports) tr.left = tr.total * (1 - this.progress(tr));
    this.average(dt);
  }

  private average(dt: number): void {
    const f = this.s.flow;
    const k = Math.min(1, dt / WINDOW_MIN);
    for (const l of f.lifts) l.use += ((l.vehicle ? 1 : 0) - l.use) * k;
    const floors = new Map<string, [all: number, held: number]>(Object.keys(f.jam).map((id) => [id, [0, 0]]));
    for (const v of this.all) {
      if (v.status === 'IDLE') continue;
      const id = placeNow(v).floorId;
      const [n, held] = floors.get(id) ?? [0, 0];
      floors.set(id, [n + 1, held + (v.status === 'WAITING' || v.status === 'BLOCKED' ? 1 : 0)]);
    }
    // One vehicle that waits among two says little.
    for (const [id, [n, held]] of floors)
      f.jam[id] = (f.jam[id] ?? 0) + (held / Math.max(4, n) - (f.jam[id] ?? 0)) * k;
  }

  /** Loading and unloading that begins or ends by now. */
  private work(v: VehicleRt): void {
    if (v.steps.length === 0) return;
    const now = this.clock + 1e-9;
    for (const step of v.steps) {
      if (step.t0 > now) break;
      if (step.kind !== 'work' || step.done || !v.trip || step.tr !== v.trip.tr) continue;
      if (step.what === 'UNLOAD' && !step.begun) {
        step.begun = true;
        // No room: it keeps the load for now.
        if (!this.flow.accepts(this.transport(v))) {
          step.what = 'STAY';
          this.giveUp(v);
        }
      }
      if (step.t1 > now) break;
      step.done = true;
      if (step.what === 'LOAD') this.trip(v).state = 'LOADED';
      if (step.what !== 'UNLOAD') continue;
      const id = v.trip.tr;
      this.trip(v).state = 'DONE';
      v.trip = v.next ?? null;
      delete v.next;
      this.flow.deliver(id);
    }
    if (v.steps.at(-1)!.t1 <= now) {
      const end = this.endOf(this.bodies.get(v.id)!, v.steps.at(-1)!);
      v.pos = end.at;
      v.heading = end.heading;
      v.steps = [];
      if (this.table) this.hold(v);
    }
  }

  /** When a vehicle is going to load or unload what its trip is about. */
  private due(v: VehicleRt, what: 'LOAD' | 'UNLOAD') {
    return v.steps.find(
      (x): x is WorkRt => x.kind === 'work' && x.what === what && !x.done && x.tr === v.trip?.tr,
    );
  }

  /** The trip after the present one has to be done by somebody else. */
  private giveUp(v: VehicleRt): void {
    if (!v.next) return;
    const trip = this.s.flow.transports.find((t) => t.id === v.next!.tr)!.trips[v.next.n]!;
    trip.state = 'WAITING';
    trip.vehicle = null;
    for (const step of v.steps)
      if (step.kind === 'work' && step.tr === v.next.tr && !step.done) {
        step.what = 'STAY';
        delete step.tr;
      }
    delete v.next;
  }

  /** Vehicles whose timetable does not get them where they have to go, such as after machines were moved. */
  private resume(): void {
    // One that got home while it had no way anywhere is free again: nothing holds it there, and it may take loads.
    for (const v of this.all)
      if (v.blocked && !v.trip && this.s.t >= v.blocked.retry && v.steps.length === 0 && this.atHome(v))
        delete v.blocked;
    const lost = this.all.filter((v) =>
      v.trip ? !this.due(v, 'UNLOAD') : v.steps.length === 0 && !this.atHome(v),
    );
    if (lost.length === 0) return;
    lost.sort((p, q) => this.rank(q) - this.rank(p) || q.waited - p.waited);
    for (const v of lost) {
      if (v.blocked && this.s.t < v.blocked.retry) continue;
      const tr = v.trip ? this.transport(v) : null;
      const loaded = tr !== null && this.trip(v).state === 'LOADED';
      try {
        const start = this.startFor(v);
        let tasks = tr ? this.tasks(v, tr, loaded) : this.homeTasks(v);
        if (tr && loaded && !this.flow.accepts(tr)) {
          const dest = toWorld(stopPlace(tr.to, 'in', this.s.layout));
          const there = Math.hypot(dest[0] - start.at[0], dest[2] - start.at[2]) < 0.1;
          const next = v.steps.find((x) => x.t0 > this.clock);
          // It waits where it is for as long as nobody else needs the place, or else at home.
          if (!there && v.steps.length > 0) continue;
          if (there && v.steps.length > 0 && next && next.t0 > this.clock + STAY_MIN / 2) continue;
          if (!there && this.atHome(v)) continue;
          tasks = there
            ? [{ kind: 'stay', min: STAY_MIN, goal: 'DEST' }, ...this.homeTasks(v)]
            : this.homeTasks(v);
        }
        const steps = this.find(v, start, tasks);
        if (steps) {
          this.commit(v, steps);
          if (tr) this.flow.blockTransport(tr, null);
        } else this.clear(v);
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
        const retry = Math.floor(this.s.t) + 1;
        if (tr) this.flow.blockTransport(tr, error.message);
        if (tr && !loaded) {
          // Somebody else may collect it once there is a way.
          this.trip(v).state = 'WAITING';
          this.trip(v).vehicle = null;
          tr.retry = retry;
          v.trip = null;
        } else v.blocked = { note: error.message, retry };
        this.clear(v);
      }
    }
  }

  /** A vehicle that cannot go on drives home, so that it is in nobody's way. */
  private clear(v: VehicleRt): void {
    if (v.steps.some((x) => x.t1 > this.clock) || this.atHome(v)) return;
    const { blocked } = v;
    // Others may have stopped right next to it: it keeps less distance to get away from them. Never so little that a
    // corner of it is left out: what is booked must still cover the whole vehicle.
    const body = this.bodies.get(v.id)!;
    const r = body.r - PAD + 0.02;
    const side = body.r - PAD;
    const close = { ...body, half: body.half - Math.sqrt(r * r - side * side), r, turn: body.turn - 0.02 };
    const start = this.startFor(v);
    const go = (to: Place, avoid?: readonly Round[], b = close) =>
      this.draft(v, start, [{ kind: 'go', to, goal: 'HOME' }], avoid, undefined, b);
    // Part of the way only if it does not end in a corner: at an angle there, it may block the next one, and that one it.
    const square = (list: StepRt[] | null) =>
      list && this.square(this.endOf(body, list.at(-1)!).heading) ? list : null;
    let steps: StepRt[] | null = null;
    let reached: Place | null = null;
    try {
      steps = go(bay(v.id), undefined, body) ?? go(bay(v.id));
      reached = this.reached;
    } catch (error) {
      if (!(error instanceof RouteError)) throw error;
      v.blocked = { note: error.message, retry: Math.floor(this.s.t) + 1 };
      return;
    }
    try {
      steps ??= go(bay(v.id), this.standing(v));
      // Not all the way: a part of it may be enough for somebody else to get past.
      if (!steps && reached && v.waited > 0.5) {
        const [x, , z] = toWorld(reached);
        if (Math.hypot(x - start.at[0], z - start.at[2]) > 1) steps = square(go(reached));
      }
    } catch (error) {
      if (!(error instanceof RouteError)) throw error;
    }
    // Two that stand side by side may each need to turn first, into the other. A little way straight on is enough;
    // one stopped in a corner, at an angle, goes a little way along an aisle instead, the one nearest to straight on.
    const aisles = [0, 1, 2, 3]
      .map((k) => (k * Math.PI) / 2)
      .filter((a) => Math.abs(wrap(a - start.heading)) < Math.PI / 2 - 0.05)
      .sort((a, b) => Math.abs(wrap(a - start.heading)) - Math.abs(wrap(b - start.heading)));
    if (!steps && v.waited > NUDGE_MIN)
      for (const way of [start.heading, ...aisles]) {
        for (const d of NUDGE_M) {
          const ahead: Point3 = [
            start.at[0] + d * Math.cos(way),
            start.at[1],
            start.at[2] + d * Math.sin(way),
          ];
          try {
            steps = square(go(placeAt(ahead)));
          } catch (error) {
            if (!(error instanceof RouteError)) throw error;
          }
          if (steps) break;
        }
        if (steps) break;
      }
    if (steps) this.commit(v, steps);
    v.blocked = blocked;
  }

  private rank(v: VehicleRt): number {
    return v.trip ? (this.transport(v).urgent ? 2 : 1) : 0;
  }

  // ---------------------------------------------------------------- doors

  private get doors(): DoorRt[] {
    const list = (this.s.flow.doors ??= newDoors());
    // Saved before V3.4, a fault was only true or false: the drive had stopped.
    for (const door of list) {
      const was = (door as { fault: unknown }).fault;
      if (typeof was === 'boolean') door.fault = was ? 'MOTOR_FAILURE' : null;
    }
    return list;
  }

  closedDoors(): string[] {
    return this.doors.flatMap((d) => (d.fault ? [d.id] : []));
  }

  /** Doors each point of a way, as a vehicle sees it, reaches into. */
  private doorBitsOf(path: readonly Point3[], b: Body): Uint8Array {
    let byAxle = this.doorBits.get(path);
    if (!byAxle) this.doorBits.set(path, (byAxle = new Map()));
    let bits = byAxle.get(b.axle);
    if (!bits) {
      const level = levelOf(path[0]![1]);
      const marks = marksOf(path, b.axle);
      bits = new Uint8Array(marks.length);
      if (level === 1)
        marks.forEach((m, k) => (bits![k] = doorsIn(this.under(b, m.spot.x, m.spot.z, m.spot.heading, 1))));
      byAxle.set(b.axle, bits);
    }
    return bits;
  }

  /**
   * Top speed on each stretch of a way, from the point before. Slower once it is close to a door: it is detected
   * there, and the door has to be open before it gets to the doorway. A vehicle slows down where doors are anyway.
   */
  private doorSpeeds(path: readonly Point3[], b: Body): Float64Array {
    const marks = marksOf(path, b.axle);
    const bits = this.doorBitsOf(path, b);
    const speed = new Float64Array(marks.length).fill(b.top);
    for (let k = 0; k < marks.length; k++) {
      if (!bits[k] || (k > 0 && bits[k - 1] === bits[k])) continue;
      const d = Math.log2(bits[k]! & -bits[k]!);
      const limit = Math.min(b.top, DOOR_SENSE_M / DOORS[d]!.openMin);
      const clear = marks[Math.max(0, k - 1)]!.s;
      let out = k;
      while (out + 1 < marks.length && bits[out + 1]) out++;
      for (let j = 1; j <= out; j++)
        if (marks[j]!.s > clear - DOOR_SENSE_M) speed[j] = Math.min(speed[j]!, limit);
    }
    return speed;
  }

  /**
   * Doorways along a way that is being planned: whoever passes holds the doorway, and may not get there before the
   * door has had time to open. A door that is out of service cannot be passed; only a vehicle that is in it already
   * may leave, and only if the opening the fault left clears it.
   */
  private doorways(poses: Pose[], start: Start, v: VehicleRt): void {
    let leaving = true;
    poses.forEach((p, i) => {
      let bits = 0;
      for (const a of p.areas) bits |= doorsIn(a);
      if (!bits) {
        leaving = false;
        return;
      }
      const extra: Area[] = [];
      for (let d = 0; bits >> d; d++) {
        if (!(bits & (1 << d))) continue;
        const a = p.areas[0]!;
        extra.push({ ...DOORWAYS[d]!, before: a.before, after: a.after });
        const door = this.doors[d]!;
        // Where it stands it may stay. On from there, through the doorway, only if the door leaves it room.
        if (i === 0) continue;
        if (leaving) {
          if (!this.mayPass(v, d)) (p.closed ??= []).push([-EVER, EVER]);
          continue;
        }
        const def = DOORS[d]!;
        const now = start.time <= this.clock + 1e-6;
        const until = door.fault ? EVER : start.time + def.openMin * (1 - (now ? door.open : 0));
        if (until > start.time) (p.closed ??= []).push([-EVER, until]);
      }
      p.areas.push(...extra);
    });
  }

  /** Where a step takes a vehicle through doors. */
  private crossingsOf(v: VehicleRt, step: StepRt): Crossing[] {
    let out = this.crossed.get(step);
    if (out) return out;
    out = [];
    this.crossed.set(step, out);
    if (step.kind !== 'drive' || levelOf(step.path[0]![1]) !== 1) return out;
    const b = this.bodies.get(v.id)!;
    const marks = marksOf(step.path, b.axle);
    const bits = this.doorBitsOf(step.path, b);
    const { knots } = step;
    const [s0, s1] = [knots[0]![1], knots.at(-1)![1]];
    for (let k = 0; k < marks.length; k++) {
      if (!bits[k] || marks[k]!.s < s0 - MARK || marks[k]!.s > s1 + MARK) continue;
      for (let d = 0; bits[k]! >> d; d++) {
        if (!(bits[k]! & (1 << d)) || (k > 0 && bits[k - 1]! & (1 << d) && marks[k - 1]!.s >= s0 - MARK))
          continue;
        let last = k;
        while (last + 1 < marks.length && bits[last + 1]! & (1 << d)) last++;
        const clear = marks[Math.max(0, k - 1)]!.s;
        const after = marks[last + 1]?.s ?? Infinity;
        const zone = clear - DOOR_SENSE_M;
        const enter = clear >= s0 ? timesAt(knots, clear)[0] : step.t0;
        // Detected when it reaches the zone; if it was planned from inside it, when it was planned. Never after it
        // got to the doorway: a way that goes on from an earlier one may have reached it before it was planned.
        const sense = zone >= s0 ? timesAt(knots, zone)[0] : Math.min(step.since ?? step.t0, enter);
        const beyond = after + DOOR_SENSE_M;
        out.push({
          door: d,
          sense: Math.min(sense, enter),
          enter,
          leave: after <= s1 ? timesAt(knots, after)[0] : step.t1,
          gone: beyond <= s1 ? timesAt(knots, beyond)[0] : step.t1,
          clear,
        });
      }
    }
    return out;
  }

  /** Works out who is going through which door, after timetables changed. */
  private plotCrossings(): void {
    const now = this.clock;
    this.crossings = [];
    this.standing_.clear();
    for (const v of this.all) {
      for (const step of v.steps)
        if (step.t1 >= now - 1)
          for (const c of this.crossingsOf(v, step))
            if (Math.max(c.leave + DOORS[c.door]!.holdMin, c.gone) >= now) this.crossings.push({ ...c, v });
      const step = this.current(v);
      if (step && step.kind === 'drive' && step.t1 > now) continue;
      const b = this.bodies.get(v.id)!;
      const bits = doorsIn(this.under(b, v.pos[0], v.pos[2], v.heading, levelOf(v.pos[1])));
      for (let d = 0; bits >> d; d++) if (bits & (1 << d)) this.standing_.set(d, v.id);
    }
  }

  /** Runs the doors for a while: open for whoever is detected or in the doorway, closed some time after. */
  private runDoors(dt: number): void {
    const now = this.clock;
    this.doors.forEach((door, d) => {
      const def = DOORS[d]!;
      let wanted = false;
      let first: (Crossing & { v: VehicleRt }) | null = null;
      for (const c of this.crossings) {
        if (c.door !== d || c.sense > now + 1e-9) continue;
        if (now <= c.leave + def.holdMin) wanted = true;
        if (now <= c.leave && (!first || c.enter < first.enter)) first = c;
        if (c.leave > now - dt && c.leave <= now) door.passes.push(round4(now));
      }
      const standing = this.standing_.get(d) ?? null;
      door.vehicle = first?.v.id ?? standing;
      while (door.passes.length > 0 && door.passes[0]! < now - 60) door.passes.shift();
      if (door.fault) {
        // The leaves stay where they are, or, fail safe, open fully and stay open. Nobody new is let through, and a
        // vehicle that could not stop when it failed passes only through an opening that clears it (see setDoorFault):
        // for one that it did not clear, it opens first.
        const releasing =
          (door.release?.length ?? 0) > 0 &&
          this.crossings.some((c) => c.door === d && c.leave >= now && door.release!.includes(c.v.id));
        if (!releasing && door.release?.length) door.release = [];
        if (DOOR_FAULTS[door.fault].leaves === 'OPEN' || releasing)
          door.open = Math.min(1, door.open + dt / def.openMin);
        door.state = 'FAULT';
      } else if (wanted || standing) {
        door.open = Math.min(1, door.open + dt / def.openMin);
        door.state = door.open < 1 ? 'OPENING' : wanted ? 'OPEN' : 'BLOCKED';
      } else if (door.open > 0) {
        door.open = Math.max(0, door.open - dt / def.closeMin);
        door.state = door.open > 0 ? 'CLOSING' : 'CLOSED';
      } else door.state = 'CLOSED';
      if (this.record && !this.past) {
        const list = this.doorTrail.get(d) ?? [];
        this.doorTrail.set(d, list);
        const n = list.length;
        if (n >= 4 && list[n - 1] === round3(door.open) && list[n - 3] === list[n - 1]) list.splice(-2);
        else if (n >= 4) {
          const [t0, a0, t1, a1] = list.slice(-4) as [number, number, number, number];
          const expected = a0 + ((a1 - a0) * (now - t0)) / Math.max(1e-9, t1 - t0);
          if (Math.abs(expected - door.open) < 0.002 && Math.sign(a1 - a0) === Math.sign(door.open - a1))
            list.splice(-2);
        }
        list.push(round4(now), round3(door.open));
      }
    });
  }

  /** What happened to vehicles when doors failed: for tests and the debug view. */
  readonly faultLog: {
    door: string;
    fault: DoorFault;
    passed: number;
    stopped: number;
    unsafe: number;
    held: number;
    released: number;
    /** How far open the door was, for each vehicle too close to stop, and for each that found no place to stop. */
    close: number[];
    left: number[];
  }[] = [];

  /** Whether a vehicle may still go through a door that has just failed, as far as its leaves go. */
  private mayPass(v: VehicleRt, d: number): boolean {
    const door = this.doors[d]!;
    if (!door.fault) return true;
    // Already through the opening when it failed: it was open for it, and the door does not close onto it.
    if (this.passing(v, d) || door.release?.includes(v.id)) return true;
    return (
      DOOR_FAULTS[door.fault].leaves === 'OPEN' || clears(DOORS[d]!, door.open, fleetById.get(v.id)!.type)
    );
  }

  /**
   * Simulates a door going out of service with a fault, or coming back (null). Vehicles that can still stop in front of
   * it do, and look for another way. One that cannot stop any more goes through only if the opening clears it;
   * otherwise it is stopped as close as it can be (see emergencyStop). Nothing here reaches any real equipment.
   */
  setDoorFault(id: string, fault: DoorFault | null): boolean {
    const d = this.doors.findIndex((x) => x.id === id);
    if (d < 0) return false;
    const door = this.doors[d]!;
    door.fault = fault;
    door.release = [];
    // The timetable is built on first use: plans are made again below, against it.
    void this.floor;
    if (!fault) {
      // What the door held up is tried again at once, and no longer said to wait for it.
      const said = `${doorById.get(id)!.name} is out of service`;
      for (const tr of this.s.flow.transports) {
        tr.retry = null;
        if (tr.note === said) this.flow.blockTransport(tr, null);
      }
      for (const v of this.all)
        if (v.blocked?.note === said || v.blocked?.note === this.stopNote(d)) delete v.blocked;
        else if (v.blocked) v.blocked.retry = 0;
    } else {
      const log = {
        door: id,
        fault,
        passed: 0,
        stopped: 0,
        unsafe: 0,
        held: 0,
        released: 0,
        close: [] as number[],
        left: [] as number[],
      };
      const pending = new Map<VehicleRt, Start>();
      for (const v of this.all) {
        const ahead = v.steps.some((step) =>
          this.crossingsOf(v, step).some((c) => c.door === d && c.enter > this.clock + 1e-9),
        );
        if (!ahead) continue;
        const cut = this.startFor(v, true);
        const last = cut.steps.at(-1);
        // Too close to stop: its plan stands, if the door leaves it room.
        const close =
          last?.kind === 'drive' &&
          this.crossingsOf(v, last).some((c) => c.door === d && c.enter <= cut.time + 1e-9);
        if (close) log.close.push(round3(door.open));
        if (close && this.mayPass(v, d)) {
          log.passed++;
          continue;
        }
        pending.set(v, cut);
      }
      const before = pending.size;
      // One that finds no plan may find one once others, still booked to pass where it would stop, have a new one.
      for (let changed = true; changed && pending.size > 0;) {
        changed = false;
        for (const [v, cut] of pending)
          if (this.stopShort(v, cut)) {
            pending.delete(v);
            changed = true;
          }
      }
      // Where it would stop, somebody else may be about to pass: coming towards it, say, as planned, with no way to
      // back up. Further on, but before the door, that one has passed. It stops there, if anywhere.
      for (let changed = true; changed && pending.size > 0;) {
        changed = false;
        for (const v of pending.keys())
          if (this.later(v, d).some((start) => this.stopShort(v, start))) {
            pending.delete(v);
            changed = true;
          }
      }
      log.stopped = before - pending.size;
      // Any others go through first, as planned, if the opening clears them: vehicles cannot back up, and one that
      // stopped where another was to pass would block it for good. A plan is never cut short, but only replaced by one
      // that is free. One that the opening does not clear is stopped all the same (see emergencyStop).
      for (const v of pending.keys()) {
        log.left.push(round3(door.open));
        if (this.mayPass(v, d)) {
          log.passed++;
          continue;
        }
        log.unsafe++;
        if (this.emergencyStop(v, d)) {
          log.held++;
          continue;
        }
        // The safety interlock: never a vehicle that cannot stop against leaves that do not clear it. The door opens for
        // it first, and holds. Counted in the log, and shown on the door.
        (door.release ??= []).push(v.id);
        log.released++;
      }
      this.faultLog.push(log);
      if (this.faultLog.length > 50) this.faultLog.shift();
    }
    this.plotCrossings();
    if (door.fault) door.state = 'FAULT';
    // Back in service: it closes unless somebody comes (see runDoors).
    else door.state = door.open > 0 ? 'CLOSING' : 'CLOSED';
    return true;
  }

  /** Whether a vehicle is in a doorway now, as planned or as it stands. */
  private passing(v: VehicleRt, d: number): boolean {
    const now = this.clock;
    if (this.standing_.get(d) === v.id) return true;
    return this.crossings.some((c) => c.v === v && c.door === d && c.enter <= now + 1e-9 && c.leave >= now);
  }

  private stopNote(d: number): string {
    return `Emergency stop at ${DOORS[d]!.name}`;
  }

  /**
   * A vehicle that cannot stop short of a failed door and that its opening does not clear: it brakes at once and waits
   * where it comes to a stop. Whoever was to pass there then has to stop short of it in turn. All of that is tried on
   * the timetable first, and kept only if every one of them finds a place to stop; otherwise nothing changes and false
   * is returned, which is counted, never hidden.
   */
  private emergencyStop(v: VehicleRt, d: number): boolean {
    const plan = v.steps;
    v.steps = this.startFor(v, true).steps;
    this.hold(v);
    const undo: [VehicleRt, StepRt[]][] = [[v, plan]];
    const fixes: (() => void)[] = [];
    const byIndex = new Map(this.all.map((x) => [this.bodies.get(x.id)!.i, x]));
    let ok = true;
    for (let round = 0; ok && round < 3; round++) {
      const others = new Set<VehicleRt>();
      for (const [x] of undo) for (const o of this.clashing(x, byIndex)) others.add(o);
      if (others.size === 0) break;
      for (const o of others) {
        const fix =
          this.stopPlan(o, this.startFor(o, true)) ??
          this.later(o, d)
            .map((start) => this.stopPlan(o, start))
            .find((x) => x !== null) ??
          null;
        if (!fix) {
          ok = false;
          break;
        }
        undo.push([o, o.steps]);
        o.steps = fix.steps;
        this.hold(o);
        fixes.push(fix.make);
      }
    }
    if (ok) ok = undo.every(([x]) => !this.clashes(x));
    if (!ok) {
      for (const [x, steps] of undo.reverse()) {
        x.steps = steps;
        this.hold(x);
      }
      return false;
    }
    this.giveUp(v);
    this.hold(v);
    v.blocked = { note: this.stopNote(d), retry: 0 };
    for (const make of fixes) make();
    return true;
  }

  /** Vehicles whose timetable meets that of this one. */
  private clashing(v: VehicleRt, byIndex: Map<number, VehicleRt>): VehicleRt[] {
    const i = this.bodies.get(v.id)!.i;
    const out = new Set<VehicleRt>();
    for (const slot of this.slots(v))
      this.floor.query(i, slot, slot.from, (from, to, o) => {
        const u = byIndex.get(o);
        if (u && from < slot.to && to > slot.from) out.add(u);
      });
    return [...out];
  }

  /** Places further on where a vehicle could stop before it reaches a door, as it drives, on the way it was to go. */
  private later(v: VehicleRt, d: number): Start[] {
    let enter = EVER;
    for (const step of v.steps)
      for (const c of this.crossingsOf(v, step))
        if (c.door === d && c.enter > this.clock) enter = Math.min(enter, c.enter);
    const out: Start[] = [];
    for (let k = 1; k <= LATER_TRIES; k++) {
      const t = this.clock + ((enter - this.clock) * k) / (LATER_TRIES + 1);
      // Only driving and turning on the spot until then: a load is taken, or a lift, as planned, or not at all.
      if (v.steps.some((x) => x.t0 < t && x.t1 > this.clock && x.kind !== 'drive' && x.kind !== 'turn'))
        break;
      const start = this.startFor(v, true, t);
      const last = start.steps.at(-1);
      if (
        last?.kind === 'drive' &&
        this.crossingsOf(v, last).some((c) => c.door === d && c.enter <= start.time + 1e-9)
      )
        break;
      out.push(start);
    }
    return out;
  }

  /**
   * A new plan for a vehicle that stops short of a door that went out of service, from where it can stop: on with its
   * trip another way if there is one, else home, else waiting where it stops. Each is planned against the timetable
   * like any other, so nobody else is in its way, ever. A plan is never just cut short: the vehicle would stand where
   * others are booked to pass after it. False, with nothing changed, if there is no such plan.
   */
  private stopShort(v: VehicleRt, start: Start): boolean {
    const plan = this.stopPlan(v, start);
    plan?.make();
    return plan !== null;
  }

  /** The same, found but not yet made: what makes it, or null. Only the timetable is used to find it. */
  private stopPlan(v: VehicleRt, start: Start): { steps: StepRt[]; make: () => void } | null {
    const attempt = (tasks: readonly Task[]): StepRt[] | null | RouteError => {
      try {
        return this.find(v, start, tasks);
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
        return error;
      }
    };
    let blocked: { note: string; retry: number } | undefined;
    let steps: StepRt[] | null = null;
    let lost: RouteError | null = null;
    const loaded = v.trip !== null && this.trip(v).state === 'LOADED';
    if (v.trip) {
      const onward = attempt(this.tasks(v, this.transport(v), loaded));
      if (onward instanceof RouteError) {
        lost = onward;
        if (loaded) blocked = { note: onward.message, retry: Math.floor(this.s.t) + 1 };
      } else steps = onward;
    }
    if (!steps) {
      const home = attempt(this.homeTasks(v));
      if (home instanceof RouteError) blocked ??= { note: home.message, retry: Math.floor(this.s.t) + 1 };
      else steps = home;
    }
    if (!steps) {
      const wait = attempt([{ kind: 'stay', min: STAY_MIN, goal: 'HOME' }]);
      if (wait && !(wait instanceof RouteError)) steps = wait;
    }
    if (!steps) return null;
    const found = steps;
    const make = () => {
      if (lost && v.trip) {
        const tr = this.transport(v);
        this.flow.blockTransport(tr, lost.message);
        if (!loaded) {
          // Somebody else may collect it once there is a way.
          this.trip(v).state = 'WAITING';
          this.trip(v).vehicle = null;
          tr.retry = Math.floor(this.s.t) + 1;
          v.trip = null;
        }
      }
      this.giveUp(v);
      this.commit(v, found);
      if (blocked) v.blocked = blocked;
    };
    return { steps: found, make };
  }

  doorsLive(): DoorLive[] {
    return this.doors.map((door, d) => ({
      id: door.id,
      state: door.state,
      open: round3(door.open),
      vehicleId: door.vehicle,
      queue: [...this.waitingAt.values()].filter((x) => x === d).length,
      motion: this.doorTrail.get(d) ?? [],
      passes: door.passes.length,
      fault: door.fault,
      release: door.release ?? [],
      sensors: this.sensorsOf(d),
      zones: this.zonesOf(d),
      standing: this.standing_.get(d) ?? null,
    }));
  }

  /** What the safety sensors of a door see now: who comes up to it, who is in the doorway and who drives away. */
  sensorsOf(d: number): DoorSensors {
    const zones = this.crossings.filter((c) => c.door === d).map((c) => zoneOf(c, c.v.id));
    return sensorsAt(zones, this.standing_.get(d) ?? null, this.clock);
  }

  /** Passes by a door that the sensors see some time over the message window. */
  private zonesOf(d: number): DoorZone[] {
    const { from, to } = this.window;
    const out: DoorZone[] = [];
    for (const v of this.all)
      for (const step of v.steps)
        if (step.t1 >= from - 1)
          for (const c of this.crossingsOf(v, step))
            if (c.door === d && c.gone >= from && c.sense <= to) out.push(zoneOf(c, v.id));
    return out;
  }

  // ---------------------------------------------------------------- who carries what

  /** Roughly how far it is to a place, in metres. A change of floor counts as some more. */
  private far(from: Point3, [x, y, z]: Point3): number {
    return Math.abs(from[0] - x) + Math.abs(from[2] - z) + (Math.abs(from[1] - y) > 1 ? 40 : 0);
  }

  private serves(v: VehicleRt, tr: TransportRt, source: Place, here: string): boolean {
    const spec = fleetById.get(v.id)!;
    if (spec.type !== vehicleFor(tr.mode)) return false;
    // Carts serve the floor they park on. Away from it, they only take what goes back there.
    const goal = machineById.get(tr.to)?.floorId;
    return (
      spec.type !== 'CART' || (here === source.floorId && (here === spec.floorId || spec.floorId === goal))
    );
  }

  /** Whether a vehicle has nothing to do, or is only on its way back. */
  private free(v: VehicleRt): boolean {
    if (v.trip || v.blocked || this.clock < (v.tried ?? 0)) return false;
    const now = v.steps.find((x) => x.t0 <= this.clock && x.t1 > this.clock);
    return now?.kind !== 'lift' && placeNow(v).floorId !== YARD;
  }

  /** Where a vehicle can start another trip: where it is, or where it is going to unload soon. */
  private startOfTrip(v: VehicleRt): Start | null {
    if (this.free(v)) return this.startFor(v);
    if (!v.trip || v.next || v.blocked || this.clock < (v.tried ?? 0)) return null;
    const k = v.steps.findIndex((x) => x.kind === 'work' && x.what === 'UNLOAD' && x.tr === v.trip!.tr);
    const step = v.steps[k];
    if (step?.kind !== 'work' || step.t1 - this.clock > SOON_MIN) return null;
    return { steps: v.steps.slice(0, k + 1), time: step.t1, at: step.at, heading: step.heading };
  }

  /**
   * Gives waiting loads to vehicles that are free. The nearest ones first, for no vehicle to drive far with nothing on
   * board, but the longer a load has been waiting, the further a vehicle comes for it.
   */
  private dispatch(): void {
    const t = this.s.t;
    const open = this.s.flow.transports.filter(
      (tr) => (tr.retry === null || t >= tr.retry) && tr.trips.some((x) => x.state === 'WAITING'),
    );
    if (open.length > 0) {
      const idle: Candidate[] = this.all.flatMap((v) => {
        const start = this.startOfTrip(v);
        return start ? [{ v, start, floorId: placeAt(start.at).floorId }] : [];
      });
      const cost = (tr: TransportRt): number => {
        const source = stopPlace(tr.from, 'out', this.s.layout);
        const at = toWorld(source);
        let least = EVER;
        for (const c of idle)
          if (this.serves(c.v, tr, source, c.floorId)) least = Math.min(least, this.approach(c, at));
        return least - AGE_M * (t - tr.started) - (tr.urgent ? URGENT_M : 0);
      };
      while (open.length > 0 && idle.length > 0) {
        let next = 0;
        let least = EVER;
        open.forEach((tr, i) => {
          const c = cost(tr);
          if (c >= least) return;
          least = c;
          next = i;
        });
        if (least > EVER / 2) break;
        this.send(open.splice(next, 1)[0]!, idle);
      }
    }
    if (this.past) return;
    if (this.s.tick % 4 === 0) this.reassign();
    for (let i = 0; i < HURRY_TRIES; i++) this.hurry();
  }

  /**
   * The earliest a vehicle could have done something at a place on its own floor: driving straight there at full
   * speed, with nobody in the way. Never later than any timetable can make it.
   */
  private soonest(start: Start, [x, y, z]: Point3, v: VehicleRt, work = HANDLING_MIN): number {
    if (Math.abs(start.at[1] - y) > 1) return -EVER;
    return start.time + Math.hypot(x - start.at[0], z - start.at[2]) / this.bodies.get(v.id)!.top + work;
  }

  /** Roughly how far a vehicle has to drive to a place, in metres. Time until it can start counts too. */
  private approach(c: Candidate, at: Point3): number {
    return this.far(c.start.at, at) + (c.start.time - this.clock) * this.bodies.get(c.v.id)!.top;
  }

  private send(tr: TransportRt, idle: Candidate[]): void {
    const source = stopPlace(tr.from, 'out', this.s.layout);
    const at = toWorld(source);
    for (const [n, trip] of tr.trips.entries()) {
      if (trip.state !== 'WAITING') continue;
      const near = idle
        .filter((c) => this.serves(c.v, tr, source, c.floorId))
        .map((c) => ({ c, far: this.approach(c, at) }))
        .sort((p, q) => p.far - q.far);
      if (near.length === 0) return;
      try {
        planRoute(source, stopPlace(tr.to, 'in', this.s.layout), this.s.layout, {
          closed: this.closedDoors(),
        });
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
        tr.retry = Math.floor(this.s.t) + 1;
        this.flow.blockTransport(tr, error.message);
        return;
      }
      // Of the nearest ones, the one that can be there first, given the traffic.
      let best: { c: Candidate; steps: StepRt[]; done: number } | null = null;
      let problem: string | null = null;
      for (const { c, far } of near.slice(0, this.past ? 1 : 2)) {
        if (best && far > near[0]!.far + 6) break;
        const { v } = c;
        try {
          const steps = this.draft(v, c.start, this.tasks(v, tr, false));
          const done = steps?.find((x) => x.kind === 'work' && x.what === 'LOAD' && x.tr === tr.id)!.t1;
          if (steps && (!best || done! < best.done)) best = { c, steps, done: done! };
          if (steps) continue;
          v.tried = this.clock + RETRY_MIN;
          idle.splice(idle.indexOf(c), 1);
        } catch (error) {
          if (!(error instanceof RouteError)) throw error;
          problem = error.message;
        }
      }
      if (!best) {
        if (problem) {
          tr.retry = Math.floor(this.s.t) + 1;
          this.flow.blockTransport(tr, problem);
        }
        return;
      }
      this.flow.blockTransport(tr, null);
      tr.retry = null;
      trip.state = 'ASSIGNED';
      const { v } = best.c;
      trip.vehicle = v.id;
      if (v.trip) v.next = { tr: tr.id, n };
      else v.trip = { tr: tr.id, n };
      const tasks = this.tasks(v, tr, false);
      this.commit(v, this.better(v, best.c.start, tasks, best.steps) ?? best.steps);
      idle.splice(idle.indexOf(best.c), 1);
    }
  }

  /** What is left to do for a vehicle that is on its way with, or to, its load, or back to its bay. Null if unclear. */
  private left(v: VehicleRt): Task[] | null {
    if (!v.trip) return v.next ? null : this.homeTasks(v);
    if (!this.due(v, 'UNLOAD')) return null;
    const first = this.tasks(v, this.transport(v), this.trip(v).state === 'LOADED');
    const then = v.next && this.s.flow.transports.find((t) => t.id === v.next!.tr);
    if (!then) return first;
    const last = first.findIndex((x) => x.kind === 'work' && x.what === 'UNLOAD');
    return [...first.slice(0, last + 1), ...this.tasks(v, then, false)];
  }

  /**
   * Somebody on foot wants to cross. Vehicles that would be in the way slow down or stop before the crossing, if they
   * still can and it does not hold them up for long. If one cannot, all of them go on as they were going to, and whoever
   * wants to cross has to wait. `i` is the place of that person in the timetable.
   */
  giveWay(i: number, slots: readonly Slot[]): boolean {
    const met = new Set<number>();
    for (const slot of slots)
      this.floor.query(i, slot, slot.from, (from, to, o) => {
        if (from < slot.to && to > slot.from) met.add(o);
      });
    const list = this.all.filter((v) => met.has(this.bodies.get(v.id)!.i));
    if (list.length < met.size || list.length > WAY_FOR) return false;
    const was = list.map((v) => v.steps);
    this.floor.set(i, slots);
    const made = list.every((v) => {
      const now = this.current(v);
      if (v.blocked || !now || (now.kind !== 'drive' && now.kind !== 'turn')) return false;
      try {
        const tasks = this.left(v);
        const steps = tasks && this.draft(v, this.startFor(v), tasks);
        if (!steps || this.doneBy(steps) > this.doneBy(v.steps) + WAY_MIN) return false;
        this.commit(v, steps);
        return !this.clashes(v, i);
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
        return false;
      }
    });
    if (!made)
      list.forEach((v, k) => {
        if (v.steps === was[k]) return;
        v.steps = was[k]!;
        this.hold(v);
      });
    return made;
  }
  /** When a vehicle has handed over the last of what it carries, or else is done. */
  private doneBy(steps: readonly StepRt[]): number {
    return (steps.findLast((x) => x.kind === 'work' && x.what === 'UNLOAD') ?? steps.at(-1)!).t1;
  }

  /** Looks for a better timetable for the vehicle that has been waiting the longest: others may have made room. */
  private hurry(): void {
    let v: VehicleRt | null = null;
    for (const u of this.all) {
      if (u.status !== 'WAITING' || !u.trip || u.waited < HURRY_MIN || this.clock < (u.tried ?? 0)) continue;
      if (!v || u.waited > v.waited) v = u;
    }
    const due = v && this.due(v, 'UNLOAD');
    if (!v || !due) return;
    v.tried = this.clock + RETRY_MIN;
    try {
      const tr = this.transport(v);
      const then = v.next && this.s.flow.transports.find((t) => t.id === v.next!.tr)!;
      const first = this.tasks(v, tr, this.trip(v).state === 'LOADED');
      const last = first.findIndex((x) => x.kind === 'work' && x.what === 'UNLOAD');
      const tasks = then ? [...first.slice(0, last + 1), ...this.tasks(v, then, false)] : first;
      const start = this.startFor(v);
      // Not even straight there at full speed would it unload sooner: nothing to look for.
      if (this.soonest(start, due.at, v) >= due.t1 - 0.3) return;
      const steps = this.draft(v, start, tasks);
      const sooner = steps?.find(
        (x) => x.kind === 'work' && x.what === 'UNLOAD' && x.tr === tr.id && !x.done,
      );
      if (steps && sooner!.t1 < due.t1 - 0.3) this.commit(v, steps);
    } catch (error) {
      if (!(error instanceof RouteError)) throw error;
    }
  }

  /** Hands a load that is not yet collected to a free vehicle that will be there much sooner. */
  private reassign(): void {
    const idle = this.all.filter((v) => this.free(v));
    for (const v of this.all) {
      if (idle.length === 0) return;
      if (!v.trip || v.next || this.trip(v).state !== 'ASSIGNED') continue;
      const load = this.due(v, 'LOAD');
      // Not worth it for less than two minutes.
      if (load && load.t0 - this.clock < 2) continue;
      const tr = this.transport(v);
      const source = stopPlace(tr.from, 'out', this.s.layout);
      const at = toWorld(source);
      const u = idle
        .filter((x) => this.serves(x, tr, source, placeNow(x).floorId))
        .map((x) => ({ x, far: this.far(x.pos, at) }))
        .sort((p, q) => p.far - q.far)[0];
      if (!u || (load && (u.far * 1.3) / this.bodies.get(u.x.id)!.top + 1 > load.t0 - this.clock)) continue;
      try {
        const home = this.find(v, this.startFor(v), this.homeTasks(v));
        const steps = this.find(u.x, this.startFor(u.x), this.tasks(u.x, tr, false));
        const sooner = steps?.find((x) => x.kind === 'work');
        if (!home || !sooner || (load && sooner.t0 > load.t0 - 1)) continue;
        u.x.trip = v.trip;
        this.trip(v).vehicle = u.x.id;
        v.trip = null;
        this.commit(v, home);
        // Planned again, as the other one has just taken another way.
        const again = this.find(u.x, this.startFor(u.x), this.tasks(u.x, tr, false));
        if (again) this.commit(u.x, again);
        idle.splice(idle.indexOf(u.x), 1);
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
      }
    }
  }

  /**
   * Machines were moved. Vehicles that this concerns get other timetables. If there are none that fit with those of the
   * others, all vehicles stop, and go on one after the other.
   */
  replan(): void {
    for (const tr of this.s.flow.transports) tr.retry = null;
    for (const v of this.all) if (v.blocked) v.blocked.retry = 0;
    const layout = this.s.layout;
    const wrong = (v: VehicleRt) =>
      v.steps.some((x) => {
        if (x.t1 <= this.clock) return false;
        if (x.kind === 'drive') return checkPath(x.path, layout).length > 0;
        const tr = x.kind === 'work' && this.s.flow.transports.find((t) => t.id === x.tr);
        if (x.kind !== 'work' || !tr) return false;
        const to = x.what === 'LOAD' ? stopPlace(tr.from, 'out', layout) : stopPlace(tr.to, 'in', layout);
        const [px, , pz] = toWorld(to);
        return Math.hypot(px - x.at[0], pz - x.at[2]) > 0.05;
      });
    const stuck = this.all.filter(wrong).filter((v) => {
      try {
        const tr = v.trip && this.transport(v);
        const tasks = tr ? this.tasks(v, tr, this.trip(v).state === 'LOADED') : this.homeTasks(v);
        this.giveUp(v);
        const steps = this.draft(v, this.startFor(v), tasks);
        if (steps && !steps.some((x) => x.kind === 'drive' && checkPath(x.path, layout).length > 0)) {
          this.commit(v, steps);
          return false;
        }
      } catch (error) {
        if (!(error instanceof RouteError)) throw error;
      }
      return true;
    });
    if (stuck.length > 0) this.stopAll();
  }

  /**
   * Everybody stops at once. They go on one after the other (see resume). One that stops in a corner may stand so close
   * to the next that neither can turn to drive off: it goes on out of the corner, where nobody else is in the way then.
   */
  private stopAll(): void {
    const out = new Map<VehicleRt, StepRt[]>();
    for (const v of this.all) {
      this.giveUp(v);
      const later = this.startFor(v).steps;
      v.steps = this.startFor(v, true).steps;
      if ((later.at(-1)?.t1 ?? 0) > (v.steps.at(-1)?.t1 ?? 0) + 1e-9) out.set(v, later);
      this.hold(v);
    }
    for (const [v, later] of out) {
      const cut = v.steps;
      v.steps = later;
      if (this.clashes(v)) v.steps = cut;
      else this.hold(v);
    }
  }

  /** Whether the timetable of a vehicle meets that of another one, or of the one at place `other`. */
  private clashes(v: VehicleRt, other?: number): boolean {
    const i = this.bodies.get(v.id)!.i;
    let hit = false;
    for (const slot of this.slots(v)) {
      this.floor.query(i, slot, slot.from, (from, to, o) => {
        if (from < slot.to && to > slot.from && (other === undefined || o === other)) hit = true;
      });
      if (hit) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- where things are

  private atHome(v: VehicleRt): boolean {
    const [x, y, z] = toWorld(bay(v.id));
    return Math.abs(v.pos[0] - x) < 0.5 && Math.abs(v.pos[2] - z) < 0.5 && Math.abs(v.pos[1] - y) < 1;
  }

  /** Puts a vehicle where it is at this time. */
  private place(v: VehicleRt): void {
    v.speed = 0;
    const now = this.clock;
    const k = v.steps.findLastIndex((x) => x.t0 <= now);
    const step = v.steps[k];
    if (!step) return;
    const b = this.bodies.get(v.id)!;
    if (now >= step.t1) {
      const end = this.endOf(b, step);
      v.pos = end.at;
      v.heading = end.heading;
    } else if (step.kind === 'drive') {
      const s = smoothDistance(step.knots, now, b.ramp);
      const p = pose(step.path, s, b.axle, this.spot);
      v.pos = [p.x, p.y, p.z];
      v.heading = p.heading;
      v.speed = Math.max(0, (s - smoothDistance(step.knots, now - 0.01, b.ramp)) / 0.01);
      if (v.speed < 1e-6) v.speed = 0;
    } else if (step.kind === 'turn') {
      v.pos = step.at;
      v.heading = wrap(
        step.heading + wrap(step.to - step.heading) * ease((now - step.t0) / (step.t1 - step.t0)),
      );
    } else if (step.kind === 'lift') {
      const on = this.riding(step, now - step.t0);
      v.pos = on.pos;
      v.heading = on.heading;
    } else {
      v.pos = step.at;
      v.heading = step.heading;
    }
  }

  /** What a ride looks like some minutes after it began. */
  private riding(step: Extract<StepRt, { kind: 'lift' }>, t: number) {
    return liftRide(step.path, step.heading, t, this.spot);
  }

  /** Runs a lift: with a vehicle, or to where the next one is going to need it. */
  private run(lift: LiftRt, rides: readonly Ride[], dt: number): void {
    const now = this.clock;
    const next = rides.find((r) => r.step.t1 > now);
    lift.vehicle = null;
    lift.phase = 'IDLE';
    if (!next) return;
    const { t0, path } = next.step;
    if (t0 <= now) {
      const on = this.riding(next.step, now - t0);
      lift.vehicle = next.v.id;
      lift.y = on.y;
      lift.phase = on.phase;
      return;
    }
    if (t0 - now > LIFT_MIN + 0.1) return;
    const rise = floorHeightOf(`${lift.buildingId}-2`) - floorHeightOf(`${lift.buildingId}-1`);
    const gap = path[0]![1] - lift.y;
    lift.phase = 'CALLED';
    lift.y += Math.sign(gap) * Math.min(Math.abs(gap), (rise * dt) / LIFT_MIN);
  }

  // ---------------------------------------------------------------- read

  private describe(v: VehicleRt, dt: number, pace: number): void {
    this.waitingAt.delete(v.id);
    const set = (status: VehicleRt['status'], note: string | null = null) => {
      v.status = status;
      v.note = note;
      v.waited = status === 'WAITING' || note === NO_WAY ? v.waited + dt * Math.max(0, pace) : 0;
    };
    const now = this.clock;
    const step = v.steps.find((x) => x.t0 <= now && x.t1 > now);
    if (v.blocked && !step) return set('BLOCKED', v.blocked.note);
    if (v.steps.length === 0 && !v.trip) return set(this.atHome(v) ? 'IDLE' : 'WAITING', null);
    if (pace <= 0) return set('BLOCKED', 'Transport is interrupted');
    if (step?.kind === 'work') {
      if (step.what !== 'STAY') return set(step.what === 'LOAD' ? 'LOADING' : 'UNLOADING');
      return v.trip ? set('WAITING', 'Destination full') : set('IDLE');
    }
    if (step?.kind === 'lift') return set('MOVING', 'In the lift');
    if (step?.kind === 'turn' || v.speed > 0.1) return set('MOVING');
    const next = v.steps.find((x) => x.t0 > now);
    if (v.trip && !this.due(v, 'UNLOAD') && this.transport(v).held) return set('WAITING', 'Destination full');
    if (!next && !step && v.waited > JAM_MIN) return set('BLOCKED', NO_WAY);
    if (!step && next?.kind === 'lift') return set('WAITING', 'Waiting for the lift');
    if (step?.kind === 'drive') {
      const here = distanceAt(step.knots, now);
      const door = this.crossingsOf(v, step).find(
        (c) => c.enter > now && c.clear - here < 6 && c.clear >= here - 0.5,
      );
      if (door) {
        this.waitingAt.set(v.id, door.door);
        return set('WAITING', 'Waiting for the door');
      }
    }
    if (step?.kind === 'drive') {
      const left = step.knots.at(-1)![1] - distanceAt(step.knots, now);
      if (left < 12 && next?.kind === 'work') return set('WAITING', 'Queueing');
      if (left < 12 && next?.kind === 'lift') return set('WAITING', 'Waiting for the lift');
    }
    set('WAITING', 'Giving way');
  }

  /** 0..1 */
  private progress(tr: TransportRt): number {
    const part = (trip: TripRt): number => {
      if (trip.state === 'WAITING') return 0;
      if (trip.state === 'DONE') return 1;
      const v = this.all.find((x) => x.id === trip.vehicle)!;
      const find = (what: string) =>
        v.steps.find((x) => x.kind === 'work' && x.what === what && x.tr === tr.id);
      const at = (s: StepRt | undefined) => (s ? clamp01((this.clock - s.t0) / (s.t1 - s.t0)) : 0);
      if (trip.state === 'ASSIGNED') return 0.1 * at(find('LOAD'));
      const unload = find('UNLOAD');
      if (!unload) return 0.1;
      const from = find('LOAD')?.t1 ?? v.steps[0]!.t0;
      return 0.1 + 0.8 * clamp01((this.clock - from) / Math.max(0.01, unload.t0 - from)) + 0.1 * at(unload);
    };
    return tr.trips.reduce((n, t) => n + part(t) * t.n, 0) / tr.trips.reduce((n, t) => n + t.n, 0);
  }

  /** Containers on a vehicle. While one is being handed over, the number is not whole. */
  private aboard(v: VehicleRt): number {
    if (!v.trip) return 0;
    const { n, state } = this.trip(v);
    const part = (what: 'LOAD' | 'UNLOAD') => {
      const s = this.due(v, what);
      return s ? clamp01((this.clock - s.t0) / (s.t1 - s.t0)) : 0;
    };
    return n * (state === 'LOADED' ? 1 - part('UNLOAD') : part('LOAD'));
  }

  /**
   * Who has the containers of a transport. Each is in exactly one place: one that is being handed over counts as on the
   * vehicle until it is down.
   */
  custody(tr: TransportRt): { source: number; vehicles: number; destination: number } {
    const out = { source: 0, vehicles: 0, destination: 0 };
    tr.trips.forEach((trip, n) => {
      const v = this.all.find((x) => x.trip?.tr === tr.id && x.trip.n === n);
      const on = v ? Math.ceil(this.aboard(v) - 1e-6) : 0;
      out.vehicles += on;
      out[trip.state === 'WAITING' || trip.state === 'ASSIGNED' ? 'source' : 'destination'] += trip.n - on;
    });
    return out;
  }

  /** Where vehicles load and unload, as far as any are there or on their way: one at a time, in this order. */
  stations(): StationLive[] {
    const out = new Map<
      string,
      { id: string; machineId: string; side: 'IN' | 'OUT'; t: number; v: VehicleRt }[]
    >();
    for (const v of this.all) {
      if (!v.trip) continue;
      for (const step of v.steps) {
        if (step.kind !== 'work' || step.done || step.t1 <= this.clock || !step.tr) continue;
        const tr = this.s.flow.transports.find((t) => t.id === step.tr)!;
        const side = step.what === 'LOAD' ? 'OUT' : 'IN';
        const machineId = side === 'OUT' ? tr.from : tr.to;
        const id = `${machineId}:${side}`;
        const list = out.get(id) ?? [];
        list.push({ id, machineId, side, t: step.t0, v });
        out.set(id, list);
      }
    }
    return [...out.values()].map((list) => {
      list.sort((p, q) => p.t - q.t);
      const { id, machineId, side } = list[0]!;
      const here = list.find((x) => x.t <= this.clock);
      return {
        id,
        machineId,
        side,
        capacity: 1,
        minutes: HANDLING_MIN,
        vehicleId: here?.v.id ?? null,
        queue: list.filter((x) => x !== here && x.v.note === 'Queueing').map((x) => x.v.id),
        expected: list.filter((x) => x !== here).map((x) => x.v.id),
      };
    });
  }

  /** The step a vehicle is at, or null if it has none. */
  private current(v: VehicleRt): StepRt | null {
    const now = this.clock;
    for (let k = v.steps.length - 1; k >= 0; k--) if (v.steps[k]!.t0 <= now) return v.steps[k]!;
    return null;
  }

  /** Notes what everybody is doing, for the web app to draw. */
  private sample(): void {
    if (!this.record || this.past) return;
    // Nobody is watching: only the latest part matters.
    if (this.samples >= SUBSTEPS * 40) this.clearTrails();
    const now = this.clock;
    if (this.pieces.size === 0) this.begin(this.lastSample);
    for (const v of this.all) {
      const list = this.pieces.get(v.id)!;
      const step = this.current(v);
      const last = list.at(-1)!;
      const still = step === null && last.step === null && v.pos.every((x, i) => x === last.at[i]);
      if (step !== last.step && !still)
        list.push({
          // With nothing left to do, it comes to rest when its last step ends.
          from: Math.max(this.lastSample, step?.t0 ?? Math.min(now, last.step?.t1 ?? now)),
          step,
          at: v.pos,
          heading: v.heading,
        });
      if (v.trip || this.cargo.has(v.id)) this.note(v, now);
    }
    this.lastSample = now;
    this.samples++;
  }

  /** Starts the pieces over, with what everybody is doing at a time. */
  private begin(at: number): void {
    this.windowFrom = at;
    this.doors.forEach((door, d) => this.doorTrail.set(d, [round4(at), round3(door.open)]));
    for (const v of this.all) {
      this.pieces.set(v.id, [{ from: at, step: this.current(v), at: v.pos, heading: v.heading }]);
      if (v.trip) this.note(v, at);
    }
  }

  /** Notes the containers on board, leaving out what lies on a straight line. */
  private note(v: VehicleRt, t: number): void {
    const list = this.cargo.get(v.id) ?? [];
    this.cargo.set(v.id, list);
    const a = round2(this.aboard(v));
    const n = list.length / 2;
    if (n >= 2) {
      const [t0, a0, t1, a1] = list.slice(-4) as [number, number, number, number];
      const expected = t1 > t0 ? a0 + ((a1 - a0) * (t - t0)) / (t1 - t0) : a1;
      if (Math.abs(expected - a) < 0.005 && Math.sign(a1 - a0) === Math.sign(a - a1)) list.splice(-2);
    }
    list.push(round4(t), a);
  }

  clearTrails(): void {
    this.doorTrail.clear();
    this.pieces.clear();
    this.cargo.clear();
    this.samples = 0;
    this.lastSample = this.clock;
    this.windowFrom = this.clock;
  }

  /** Samples since the last broadcast. */
  get sampleCount(): number {
    return this.samples;
  }
  /** Simulated time the samples since the last broadcast begin at, and that they reach. */
  get window(): { from: number; to: number } {
    return { from: this.pieces.size > 0 ? this.windowFrom : this.clock, to: this.clock };
  }

  /** What a vehicle did since the last broadcast, as small as it can be told. */
  private motion(v: VehicleRt): MotionPiece[] {
    const list = this.pieces.get(v.id);
    if (!list || (list.length === 1 && list[0]!.step === null)) return [];
    const b = this.bodies.get(v.id)!;
    return list.map((p, i): MotionPiece => {
      const until = list[i + 1]?.from ?? this.clock;
      return { from: round4(p.from), step: this.told(p, b, until) };
    });
  }

  private told(
    p: { from: number; step: StepRt | null; at: Point3; heading: number },
    b: Body,
    until: number,
  ): MotionStep {
    const step = p.step;
    const point = (q: Point3): Point3 => [round3(q[0]), round3(q[1]), round3(q[2])];
    if (!step) return { kind: 'rest', at: point(p.at), heading: round4(p.heading) };
    if (step.kind === 'turn')
      return {
        kind: 'turn',
        at: point(step.at),
        heading: round4(step.heading),
        to: round4(step.to),
        t0: round4(step.t0),
        t1: round4(step.t1),
      };
    if (step.kind === 'lift')
      return {
        kind: 'lift',
        path: step.path.map(point),
        heading: round4(step.heading),
        t0: round4(step.t0),
        t1: round4(step.t1),
      };
    if (step.kind === 'work') return { kind: 'rest', at: point(step.at), heading: round4(step.heading) };
    // Only the knots that matter between these times, and the part of the way they cover, with room for the axles.
    const { knots } = step;
    const [ta, tb] = [p.from - b.ramp - 1e-6, Math.min(until, step.t1) + b.ramp + 1e-6];
    let i0 = 0;
    while (i0 + 1 < knots.length && knots[i0 + 1]![0] <= ta) i0++;
    let i1 = knots.length - 1;
    while (i1 > i0 && knots[i1 - 1]![0] >= tb) i1--;
    const part = knots.slice(i0, i1 + 1);
    const s0 = Math.max(0, part[0]![1] - b.axle - 0.6);
    const s1 = Math.min(lengthOf(step.path), part.at(-1)![1] + b.axle + 0.6);
    return {
      kind: 'drive',
      path: slicePath(step.path, s0, s1).map(point),
      knots: part.map(([t, s]): Knot => [round4(t), round3(s - s0)]),
      t0: round4(step.t0),
      t1: round4(step.t1),
    };
  }

  live(): VehicleLive[] {
    return this.all.map((v) => {
      const tr = v.trip ? this.transport(v) : null;
      const trip = v.trip ? this.trip(v) : null;
      const batch = tr ? this.flow.get(tr.batch) : null;
      const step = v.steps.find((x) => x.t1 > this.clock);
      const loading = step?.kind === 'work' && step.what === 'LOAD' && step.t0 <= this.clock;
      return {
        id: v.id,
        type: fleetById.get(v.id)!.type,
        status: v.status,
        note: v.note,
        floorId: placeNow(v).floorId,
        position: [round2(v.pos[0]), round3(v.pos[1]), round2(v.pos[2])],
        heading: round2(v.heading),
        speed: round2(v.speed),
        motion: this.motion(v),
        cargo: this.cargoOf(v),
        goal: step?.goal ?? null,
        from: tr?.from ?? null,
        to: tr?.to ?? null,
        transportId: tr?.id ?? null,
        batchId: batch?.id ?? null,
        material: batch?.mat ?? null,
        product: batch?.prod ?? null,
        containers: trip && (trip.state === 'LOADED' || loading) ? trip.n : 0,
        aboard: round2(this.aboard(v)),
        unloading: trip?.state === 'LOADED',
      };
    });
  }

  /** Containers on board over the time since the last broadcast, if the number changed. */
  private cargoOf(v: VehicleRt): number[] {
    const list = this.cargo.get(v.id) ?? [];
    for (let i = 3; i < list.length; i += 2) if (list[i] !== list[1]) return list;
    return [];
  }

  /** How transport is doing as a whole. */
  logistics(): LogisticsLive {
    const f = this.s.flow;
    const count = (...list: VehicleRt['status'][]) => this.all.filter((v) => list.includes(v.status)).length;
    const trips = f.transports.flatMap((t) => t.trips);
    const stations = this.stations();
    const floors = [...new Set([...FLEET.map((x) => x.floorId), YARD])].map((floorId) => ({
      floorId,
      moving: 0,
      waiting: 0,
      congestion: round3(f.jam[floorId] ?? 0),
    }));
    for (const v of this.all) {
      if (v.status === 'IDLE') continue;
      const id = placeNow(v).floorId;
      const floor = floors.find((x) => x.floorId === id)!;
      floor[v.status === 'WAITING' || v.status === 'BLOCKED' ? 'waiting' : 'moving']++;
    }
    return {
      vehicles: this.all.length,
      active: count('MOVING', 'LOADING', 'UNLOADING'),
      waiting: count('WAITING'),
      blocked: count('BLOCKED'),
      idle: count('IDLE'),
      loaded: trips.filter((x) => x.state === 'LOADED').length,
      deliveries: f.transports.length,
      unassigned: trips.filter((x) => x.state === 'WAITING').length,
      urgent: f.transports.filter((x) => x.urgent).length,
      stations: {
        busy: stations.filter((x) => x.vehicleId !== null).length,
        queued: stations.reduce((n, x) => n + x.queue.length, 0),
        top: stations
          .map((x) => ({
            machineId: x.machineId,
            side: x.side,
            busy: x.vehicleId !== null,
            queue: x.queue.length,
          }))
          .filter((x) => x.busy || x.queue > 0)
          .sort((p, q) => q.queue - p.queue || Number(q.busy) - Number(p.busy))
          .slice(0, 6),
      },
      floors,
    };
  }

  /** Vehicles that wait for a lift, by building. */
  liftQueue(buildingId: string): number {
    return this.all.filter(
      (v) =>
        v.note === 'Waiting for the lift' &&
        v.steps.some((x) => x.kind === 'lift' && x.t0 > this.clock && x.buildingId === buildingId),
    ).length;
  }

  /** The way still ahead of each vehicle, in scene coordinates. For inspection only. */
  routes(): { id: string; path: Point3[] }[] {
    return this.all.flatMap((v) => {
      const path = v.steps.flatMap((x) =>
        x.t1 > this.clock && (x.kind === 'drive' || x.kind === 'lift') ? x.path : [],
      );
      return path.length > 0 ? [{ id: v.id, path }] : [];
    });
  }

  // ---------------------------------------------------------------- older snapshots

  /** Snapshots from before there were timetables: vehicles start from their bays, with what they had on board. */
  adopt(): void {
    const f = this.s.flow;
    // Vehicles and doors added since the snapshot was saved. The others keep what they have.
    if (f.vehicles.length < FLEET.length) {
      const had = new Map(f.vehicles.map((v) => [v.id, v]));
      f.vehicles = newFleet().map((v) => had.get(v.id) ?? v);
    }
    if (f.doors && f.doors.length < DOORS.length) {
      const had = new Map(f.doors.map((d) => [d.id, d]));
      f.doors = newDoors().map((d) => had.get(d.id) ?? d);
    }
    if ((f as Partial<typeof f>).clock !== undefined) return;
    f.clock = 0;
    f.jam = {};
    const trips = new Map(f.vehicles.map((v) => [v.id, v.trip]));
    f.vehicles = newFleet();
    for (const v of f.vehicles) v.trip = trips.get(v.id) ?? null;
    f.lifts = newLifts();
    this.table = null;
  }
}

const NO_WAY = 'No free way';
