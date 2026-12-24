import {
  cargoAt,
  type DoorLive,
  type DoorSensors,
  type DoorState,
  type FlowLive,
  type MaterialType,
  liftRide,
  newSpot,
  pieceAt,
  type RidePhase,
  sensorsAt,
  type ProductId,
  type TruckLive,
  vehicleAt,
  type VehicleLive,
} from '@twin/shared';

/** Messages come twice a second, each with what happened in that time. */
export const MESSAGE_S = 0.5;
/** Seconds by which the picture stays behind the latest message, on average, so that it never runs out. */
const BEHIND_S = 0.45;
/**
 * How much faster or slower than the simulation it may play, to keep that distance. Never more than a little faster:
 * a vehicle is never shown going much faster than it does.
 */
export const FASTEST = 1.05;
const SLOWEST = 0.9;
/** A vehicle that is further than this from where it was at the end of the message before has not driven there. */
const JUMP = 0.3;

/** A load being carried, or changing hands at one end of its way. */
export interface Load {
  transportId: string;
  batchId: string;
  material: MaterialType;
  product: ProductId | null;
  /** Size of the load. */
  containers: number;
  from: string | null;
  to: string | null;
  /** What is not on board has been delivered, rather than not yet collected. */
  unloading: boolean;
  /** Containers that were on board when the message began. The others were at one end already. */
  before: number;
  /** Containers on board, as shown. Not whole while one changes hands. */
  aboard: number;
}

/** A vehicle as shown. */
export interface Shown {
  x: number;
  y: number;
  z: number;
  /** Angle from +x towards +z. */
  heading: number;
  /** Slope of the ground under it. */
  pitch: number;
  /** Metres driven. Turns the wheels. */
  odo: number;
  /** At most two: one put down and the next picked up. */
  loads: Load[];
}

interface Part {
  /** The message, or later news that came while it was played: the same moment, with nothing moved. */
  flow: FlowLive;
  samples: number;
  /** The vehicles as the message told their moves, the doors their opening, and the time that covers. */
  moves: VehicleLive[];
  doors: DoorLive[];
  window: FlowLive['window'];
}

const whole = (n: number) => Math.ceil(n - 1e-6);

type Sample = readonly [x: number, y: number, z: number, heading: number, aboard: number];
const spot = newSpot();

/** Where a vehicle is at a simulated time, between `before` (where it was at the start) and the message `after`. */
export function sampleAt(before: VehicleLive, after: VehicleLive, t: number): Sample {
  if (after.motion.length === 0 && after.cargo.length === 0)
    return [...before.position, before.heading, before.aboard];
  return vehicleAt(after, t, spot);
}

const loadOf = (v: VehicleLive): Load | null =>
  v.containers > 0 && v.transportId && v.batchId && v.material
    ? {
        transportId: v.transportId,
        batchId: v.batchId,
        material: v.material,
        product: v.product,
        containers: v.containers,
        from: v.from,
        to: v.to,
        unloading: v.unloading,
        before: 0,
        aboard: 0,
      }
    : null;

/** Whether the deck has been empty at some time up to `t`. */
function emptied(cargo: readonly number[], t: number): boolean {
  for (let i = 0; i < cargo.length && cargo[i]! <= t; i += 2) if (cargo[i + 1]! <= 0) return true;
  return false;
}

/** What a vehicle carries, or is handling, between two messages. */
export function loadsBetween(
  before: VehicleLive,
  after: VehicleLive,
  t: number,
  aboard: number,
  cargo: readonly number[] = after.cargo,
): Load[] {
  const first = loadOf(before);
  const then = loadOf(after);
  const second = then && then.transportId !== first?.transportId ? then : null;
  const out: Load[] = [];
  const done = first !== null && (second !== null || after.transportId !== first.transportId);
  const gone = done && emptied(cargo, t);
  if (first) out.push({ ...first, before: whole(before.aboard), aboard: gone ? 0 : aboard });
  if (second) out.push({ ...second, unloading: false, aboard: first && !gone ? 0 : aboard });
  return out;
}

/**
 * Shows what the simulation reports, a moment later. All vehicles are played on one clock, so whatever kept apart on the
 * simulation keeps apart on screen. Each is drawn with the same functions the simulation moves it with, on the part of its way
 * it was sent, so it never cuts a corner; and nothing is predicted, so a vehicle never leaves its way. Goods that stand still are
 * taken from the last message that was played to its end: that is the moment the vehicles have reached.
 */
export class Playback {
  readonly vehicles = new Map<string, Shown>();
  /** The state everything on screen started from. */
  shown: FlowLive | null = null;
  private queue: Part[] = [];
  private at = 0;
  private latest: FlowLive | null = null;
  /** How much faster than the simulation it played last, for those who want to know. */
  rate = 1;

  /** The message being played. */
  get playing(): FlowLive | null {
    return this.queue[0]?.flow ?? this.shown;
  }
  /** How much of it has been played, 0..1. */
  get progress(): number {
    const part = this.queue[0];
    return part ? this.at / part.samples : 1;
  }

  receive(flow: FlowLive, now: number): void {
    if (flow === this.latest) return;
    const last = this.latest;
    this.latest = flow;
    void now;
    if (!last || this.queue.length > 3 || !follows(last, flow)) return this.snap(flow);
    const end = this.queue.at(-1);
    if (flow.samples > 0)
      this.queue.push({
        flow,
        samples: flow.samples,
        moves: flow.vehicles,
        doors: flow.doors ?? [],
        window: flow.window,
      });
    // Nothing has moved: the last message, with later news.
    else if (end) end.flow = flow;
    else this.shown = flow;
  }

  private snap(flow: FlowLive): void {
    this.shown = flow;
    this.queue = [];
    this.at = 0;
    this.vehicles.clear();
    this.pose(0);
  }

  /** Everything stands still unless the simulation runs. */
  tick(now: number, dt: number, running: boolean): void {
    void now;
    if (running && this.queue.length > 0) {
      // Each message is what happened in one period: played at the pace it happened, a little faster or slower to
      // stay as far behind as planned. Never all at once, as after a pause.
      const behind = (this.queue.length - this.at / this.queue[0]!.samples) * MESSAGE_S;
      this.rate = Math.min(FASTEST, Math.max(SLOWEST, 1 + (behind - BEHIND_S) * 0.25));
      this.at += (this.queue[0]!.samples / MESSAGE_S) * this.rate * dt;
      for (let p = this.queue[0]; p && this.at >= p.samples - 1e-6; p = this.queue[0]) {
        this.at = Math.max(0, this.at - p.samples);
        this.shown = p.flow;
        this.queue.shift();
      }
      if (this.queue.length === 0) this.at = 0;
    }
    this.pose(dt);
  }

  /** How far a door is open at the time shown, or at another one. */
  doorOpen(i: number, t = this.time): number {
    const part = this.queue[0];
    const d = part?.doors[i];
    if (d) return cargoAt(d.motion, t, d.open);
    return this.shown?.doors?.[i]?.open ?? 0;
  }

  /** What a door is doing at the time shown, as its opening goes. */
  doorState(i: number): DoorState | null {
    const told = (this.queue[0]?.flow ?? this.shown)?.doors?.[i];
    if (!told) return null;
    if (told.state === 'FAULT') return 'FAULT';
    const t = this.time;
    const [a, b] = [this.doorOpen(i, t - 0.004), this.doorOpen(i, t + 0.004)];
    if (b > a + 1e-6) return 'OPENING';
    if (b < a - 1e-6) return 'CLOSING';
    if (b <= 1e-6) return 'CLOSED';
    return told.state === 'BLOCKED' ? 'BLOCKED' : b >= 0.999 ? 'OPEN' : told.state;
  }

  /**
   * The part of its ride a vehicle is in, at the time shown, in the lift whose platform stands at (x, z), or null if
   * nobody rides it: so that its gates shut and open with the ride as drawn.
   */
  liftPhase(x: number, z: number): RidePhase | null {
    const t = this.time;
    for (const v of this.queue[0]?.moves ?? this.shown?.vehicles ?? []) {
      const step = pieceAt(v.motion, t)?.step;
      if (step?.kind !== 'lift' || t < step.t0 || t >= step.t1) continue;
      const p = step.path[2]!;
      if (Math.abs(p[0] - x) > 0.5 || Math.abs(p[2] - z) > 0.5) continue;
      return liftRide(step.path, step.heading, t - step.t0).phase;
    }
    return null;
  }

  /** The road trucks at the time shown. One that changes its phase first finishes the one before. */
  trucks(): TruckLive[] {
    const before = this.shown?.trucks;
    if (!before) return [];
    const after = this.queue[0]?.flow.trucks ?? before;
    const u = this.progress;
    const share = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
    const out: TruckLive[] = [];
    for (const k of before) {
      const next = after.find((x) => x.id === k.id);
      if (next?.phase === k.phase) out.push({ ...next, progress: share(k.progress, next.progress, u) });
      else if (k.phase === 'DOCKED' ? !next : !next || u < 0.5)
        out.push({ ...k, progress: share(k.progress, 1, next ? u * 2 : u) });
      else if (next) {
        const from = k.phase === 'DOCKED' ? u : u * 2 - 1;
        out.push({ ...next, progress: share(0, next.progress, next.phase === 'DOCKED' ? 1 : from) });
      }
    }
    for (const k of after)
      if (!before.some((x) => x.id === k.id)) out.push({ ...k, progress: share(0, k.progress, u) });
    return out;
  }

  /** What the sensors of a door see at the time shown: with the vehicles and the door as they are drawn. */
  doorSensors(i: number): DoorSensors | null {
    const d = this.queue[0]?.doors[i] ?? this.shown?.doors?.[i];
    if (!d) return null;
    return sensorsAt(d.zones ?? [], d.standing ?? null, this.time);
  }

  /** Simulated time being shown. */
  get time(): number {
    const part = this.queue[0];
    if (!part) return this.shown?.window.to ?? 0;
    const { from, to } = part.window;
    return from + ((to - from) * Math.min(this.at, part.samples)) / part.samples;
  }

  private pose(dt: number): void {
    const part = this.queue[0];
    const t = this.time;
    for (const [i, v] of (this.shown?.vehicles ?? []).entries()) {
      const after = part?.flow.vehicles[i] ?? v;
      const moves = part?.moves[i] ?? v;
      const [x, y, z, heading, aboard] = sampleAt(v, moves, t);
      let m = this.vehicles.get(v.id);
      if (!m) this.vehicles.set(v.id, (m = { x, y, z, heading, pitch: 0, odo: 0, loads: [] }));
      const [dx, dy, dz] = [x - m.x, y - m.y, z - m.z];
      const along = dx * Math.cos(heading) + dz * Math.sin(heading);
      const flat = Math.hypot(dx, dz);
      m.odo += along;
      if (flat > 1e-3) m.pitch += (Math.atan2(dy, flat) * Math.sign(along) - m.pitch) * Math.min(1, dt * 12);
      else if (dy !== 0) m.pitch = 0;
      Object.assign(m, { x, y, z, heading });
      m.loads = loadsBetween(v, after, t, aboard, moves.cargo);
    }
  }

  /** Containers drawn with their vehicle instead of on the stand they are taken from, by transport. */
  handled(): Map<string, number> {
    const out = new Map<string, number>();
    const part = this.queue[0];
    for (const [i, v] of (this.shown?.vehicles ?? []).entries())
      for (const l of loadsBetween(v, part?.flow.vehicles[i] ?? v, -Infinity, 0))
        if (!l.unloading) out.set(l.transportId, (out.get(l.transportId) ?? 0) + l.containers - l.before);
    return out;
  }

  clear(): void {
    this.vehicles.clear();
    this.queue = [];
    this.at = 0;
    this.shown = this.latest = null;
  }
}

/** Whether a message goes on from where the one before it ended. */
function follows(last: FlowLive, flow: FlowLive): boolean {
  if (last.vehicles.length !== flow.vehicles.length) return false;
  if (Math.abs(flow.window.from - last.window.to) > 1e-3) return false;
  return flow.vehicles.every((v, i) => {
    const from = last.vehicles[i]!;
    const [x, y, z] = v.motion.length > 0 ? vehicleAt(v, flow.window.from, spot) : v.position;
    return (
      v.id === from.id && Math.hypot(x - from.position[0], y - from.position[1], z - from.position[2]) <= JUMP
    );
  });
}
