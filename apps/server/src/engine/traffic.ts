import { type Knot, lengthOf, newSpot, type Point3, pose, type Spot } from '@twin/shared';

export {
  along,
  distanceAt,
  type Knot,
  lengthOf,
  newSpot,
  pose,
  smoothDistance,
  type Spot,
  stretch,
} from '@twin/shared';

/** Floor held by a vehicle for a while: everything within `r` of a stretch. */
export interface Slot {
  level: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  r: number;
  from: number;
  to: number;
}

export const EVER = 1e9;
/** Size of the squares in which areas are looked up. An area is noted in every square it reaches into. */
const CELL = 2.5;
/** The squares lie in rows of so many, that begin at -NZ / 2. */
const NX = 100;
const NZ = 40;
const key = (level: number, ix: number, iz: number) => ((level - 1) * NX + ix + NX / 2) * NZ + iz + NZ / 2;

interface Held extends Slot {
  v: number;
  /** Squares it is noted in. */
  cells: number[];
  /** Last query that came across it. */
  seen: number;
  /** Bounding box. */
  bx0: number;
  bz0: number;
  bx1: number;
  bz1: number;
}

/** Calls `each` for every square that the bounding box of an area reaches into. */
function cellsOf(a: Omit<Slot, 'from' | 'to'>, each: (cell: number) => void): void {
  const i0 = Math.floor((Math.min(a.x0, a.x1) - a.r) / CELL);
  const i1 = Math.floor((Math.max(a.x0, a.x1) + a.r) / CELL);
  const j0 = Math.floor((Math.min(a.z0, a.z1) - a.r) / CELL);
  const j1 = Math.floor((Math.max(a.z0, a.z1) + a.r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) each(key(a.level, i, j));
}

/** Squared distance of a point from a stretch. */
function toStretch(x: number, z: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = dx * dx + dz * dz;
  const t = len > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / len)) : 0;
  const ex = x - x0 - dx * t;
  const ez = z - z0 - dz * t;
  return ex * ex + ez * ez;
}

const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) =>
  (bx - ax) * (z - az) - (bz - az) * (x - ax);

/** Whether two areas overlap. */
export function touches(a: Omit<Slot, 'from' | 'to'>, b: Omit<Slot, 'from' | 'to'>): boolean {
  if (a.level !== b.level) return false;
  const sum = (a.r + b.r) * (a.r + b.r) - 1e-6;
  if (
    toStretch(a.x0, a.z0, b.x0, b.z0, b.x1, b.z1) < sum ||
    toStretch(a.x1, a.z1, b.x0, b.z0, b.x1, b.z1) < sum ||
    toStretch(b.x0, b.z0, a.x0, a.z0, a.x1, a.z1) < sum ||
    toStretch(b.x1, b.z1, a.x0, a.z0, a.x1, a.z1) < sum
  )
    return true;
  return (
    side(a.x0, a.z0, a.x1, a.z1, b.x0, b.z0) * side(a.x0, a.z0, a.x1, a.z1, b.x1, b.z1) < 0 &&
    side(b.x0, b.z0, b.x1, b.z1, a.x0, a.z0) * side(b.x0, b.z0, b.x1, b.z1, a.x1, a.z1) < 0
  );
}

/**
 * Who is where, and when. A vehicle sets off only once it holds all the floor it will need, for as long as it will need
 * it, up to its parking bay. So vehicles neither touch nor wait for each other in a ring. Kept in a grid: only what is
 * nearby is compared.
 */
export class Timetable {
  private readonly cells: Held[][] = [];
  private readonly held = new Map<number, Held[]>();
  private stamp = 0;

  /** Replaces all that a vehicle holds. */
  set(v: number, slots: readonly Slot[]): void {
    for (const h of this.held.get(v) ?? [])
      for (const cell of h.cells) {
        const list = this.cells[cell]!;
        const i = list.indexOf(h);
        list[i] = list[list.length - 1]!;
        list.pop();
      }
    this.held.set(
      v,
      slots.map((s) => {
        const h: Held = {
          ...s,
          v,
          cells: [],
          seen: 0,
          bx0: Math.min(s.x0, s.x1) - s.r,
          bz0: Math.min(s.z0, s.z1) - s.r,
          bx1: Math.max(s.x0, s.x1) + s.r,
          bz1: Math.max(s.z0, s.z1) + s.r,
        };
        cellsOf(s, (cell) => {
          h.cells.push(cell);
          (this.cells[cell] ??= []).push(h);
        });
        return h;
      }),
    );
  }

  /** Forgets what is over. */
  tidy(now: number): void {
    const over = (h: Held) => h.to < now;
    for (const [v, list] of this.held)
      if (list.some(over))
        this.held.set(
          v,
          list.filter((h) => !over(h)),
        );
    this.cells.forEach((list, cell) => {
      if (list.some(over)) this.cells[cell] = list.filter((h) => !over(h));
    });
  }

  /** Calls `found` for each time that somebody else holds a part of this area after `now`. Each only once. */
  query(
    v: number,
    a: Omit<Slot, 'from' | 'to'>,
    now: number,
    found: (from: number, to: number, v: number) => void,
  ): void {
    const stamp = ++this.stamp;
    const [x0, z0] = [Math.min(a.x0, a.x1) - a.r, Math.min(a.z0, a.z1) - a.r];
    const [x1, z1] = [Math.max(a.x0, a.x1) + a.r, Math.max(a.z0, a.z1) + a.r];
    cellsOf(a, (cell) => {
      const list = this.cells[cell];
      if (!list) return;
      for (let k = 0; k < list.length; k++) {
        const h = list[k]!;
        if (h.seen === stamp || h.to < now || h.v === v) continue;
        h.seen = stamp;
        if (h.bx0 >= x1 || h.bx1 <= x0 || h.bz0 >= z1 || h.bz1 <= z0) continue;
        if (touches(h, a)) found(h.from, h.to, h.v);
      }
    });
  }
}

/** Floor needed at a point of a way, from `before` minutes before the vehicle gets there until `after` it goes on. */
export interface Area {
  level: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  r: number;
  /** Times relative to arrival and departure. If left out, as long as the way from and to the neighbouring points. */
  before?: number;
  after?: number;
}

/** A point of a way. */
export interface Pose {
  areas: Area[];
  /** Minutes to the next point. */
  next: number;
  /** A vehicle cannot wait here, but only at the point before. */
  pass?: boolean;
  /** Times at which it must not be here for other reasons. */
  closed?: [from: number, to: number][];
}

interface Window {
  lo: number;
  hi: number;
  /** Window of the point before. */
  back: number;
}

/**
 * The earliest times at which a vehicle can be at the points of its way, such that it meets nobody. It waits as close
 * to what it waits for as it may. Null if somebody stands in the way for good; `reach` is then the last point at which it
 * could stay.
 */
export function schedule(
  table: Timetable,
  v: number,
  poses: readonly Pose[],
  start: number,
  pad: number,
  reach?: { pose: number },
): { arrive: number[]; leave: number[] } | null {
  const windows: Window[][] = [];
  let before: Window[] = [];
  // Times at which a point is taken, kept in order of their start. Reused from point to point.
  const lo: number[] = [];
  const hi: number[] = [];
  let n = 0;
  let early = 0;
  let late = 0;
  const taken = (from: number, to: number) => {
    const x = from - late;
    let k = n++;
    while (k > 0 && lo[k - 1]! > x) {
      lo[k] = lo[k - 1]!;
      hi[k] = hi[k - 1]!;
      k--;
    }
    lo[k] = x;
    hi[k] = to + early;
  };
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i]!;
    const came = i > 0 ? poses[i - 1]!.next : 0;
    let soonest = start;
    if (i > 0) {
      soonest = EVER;
      for (const w of before) if (w.lo + came < soonest) soonest = w.lo + came;
    }
    n = 0;
    early = 0;
    late = 0;
    if (p.closed) for (const [from, to] of p.closed) taken(from, to);
    for (const a of p.areas) {
      early = pad + (a.before ?? came);
      late = pad + (a.after ?? p.next);
      table.query(v, a, soonest - early, taken);
    }
    const now: Window[] = [];
    const add = (from: number, to: number) => {
      if (to - from < 1e-6) return;
      if (i === 0) {
        if (from <= start + 1e-6) now.push({ lo: start, hi: to, back: -1 });
        return;
      }
      let at = EVER;
      let back = -1;
      for (let k = 0; k < before.length; k++) {
        const w = before[k]!;
        const t = Math.max(w.lo + came, from);
        if (t > to || t - came > w.hi + 1e-9 || t >= at) continue;
        at = t;
        back = k;
      }
      if (back >= 0) now.push({ lo: at, hi: p.pass ? Math.min(to, before[back]!.hi + came) : to, back });
    };
    let free = soonest;
    for (let k = 0; k < n; k++) {
      if (lo[k]! > free) add(free, lo[k]!);
      if (hi[k]! > free) free = hi[k]!;
    }
    if (free < EVER / 2) add(free, EVER);
    if (now.length === 0) return null;
    if (reach && now.some((w) => w.hi >= EVER)) reach.pose = i;
    windows.push(now);
    before = now;
  }
  // It stays at the end of the way for good.
  let k = before.findIndex((w) => w.hi >= EVER);
  if (k < 0) return null;
  const count = poses.length;
  const arrive = new Array<number>(count);
  const leave = new Array<number>(count);
  for (let i = count - 1; i >= 0; i--) {
    const w = windows[i]![k]!;
    arrive[i] = w.lo;
    leave[i] = i === count - 1 ? EVER : arrive[i + 1]! - poses[i]!.next;
    k = w.back;
  }
  // A point that cannot be waited at is reached just when it is left.
  for (let i = count - 2; i > 0; i--)
    if (poses[i]!.pass) {
      arrive[i] = leave[i]!;
      leave[i - 1] = arrive[i]! - poses[i - 1]!.next;
    }
  return { arrive, leave };
}

// ------------------------------------------------------------------ geometry of a way

/** Distance between them, in metres. */
export const MARK = 1.2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const marks = new WeakMap<readonly Point3[], Map<number, { s: number; spot: Spot }[]>>();
/** The points of a path at which a vehicle is looked at: closer to each other where it turns. */
export function marksOf(path: readonly Point3[], axle: number): { s: number; spot: Spot }[] {
  let byAxle = marks.get(path);
  if (!byAxle) marks.set(path, (byAxle = new Map()));
  let out = byAxle.get(axle);
  if (!out) {
    const len = lengthOf(path);
    const at = (s: number) => ({ s, spot: { ...pose(path, s, axle, newSpot()) } });
    out = [at(0)];
    while (out.at(-1)!.s < len - 1e-9) {
      const { s, spot } = out.at(-1)!;
      // Also in between: where it changes lanes, it soon faces the same way again.
      const turns = [0.4, 0.8, MARK].some(
        (d) => Math.abs(wrap(at(Math.min(len, s + d)).spot.heading - spot.heading)) > 0.03,
      );
      out.push(at(Math.min(len, s + (turns ? 0.5 : MARK))));
    }
    byAxle.set(axle, out);
  }
  return out;
}

// ------------------------------------------------------------------ time along a way

/** Leaves out points that lie on a straight line between their neighbours. */
export function thin(knots: readonly Knot[]): Knot[] {
  const out: Knot[] = [];
  for (const k of knots) {
    const a = out.at(-1);
    if (a && k[0] - a[0] < 1e-6 && Math.abs(k[1] - a[1]) < 1e-6) continue;
    const z = out.at(-2);
    if (a && z) {
      const s = z[1] + ((k[1] - z[1]) * (a[0] - z[0])) / (k[0] - z[0]);
      if (Math.abs(s - a[1]) < 0.005) out.pop();
    }
    out.push(k);
  }
  return out;
}

/** First and last time at a distance. */
export function timesAt(knots: readonly Knot[], s: number): [number, number] {
  const n = knots.length;
  let first = knots[n - 1]![0];
  let last = first;
  for (let i = 0; i < n; i++) {
    const b = knots[i]!;
    if (b[1] < s - 1e-6) continue;
    const a = knots[i - 1];
    first = a && b[1] > a[1] ? a[0] + ((b[0] - a[0]) * Math.max(0, s - a[1])) / (b[1] - a[1]) : b[0];
    last = first;
    for (let j = i; j < n && knots[j]![1] <= s + 1e-6; j++) last = knots[j]![0];
    break;
  }
  return [first, last];
}
