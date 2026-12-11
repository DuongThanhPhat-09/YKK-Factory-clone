import type { WarehouseDef, WarehouseLive } from '@twin/shared';
import { during } from '../machines/motion';
import { BASE, BAY, RACK_X, slotPosition } from './slots';

/** Height of the roller beds at the transfer stations: in at -x, out at +x. */
export const BED_Y = 0.8;
/** How far the forks raise a pallet to clear what it stands on. */
export const LIFT = 0.12;
/** Position of a pallet on its roller bed, from the end of the racks: at the crane, and at the far end. */
const AT_CRANE = 0.85;
const AT_END = 2.05;

/** When the steps of a movement end, as shares of it. */
export const STEPS = {
  go: 0.22,
  reach: 0.3,
  lift: 0.35,
  back: 0.43,
  carry: 0.7,
  set: 0.78,
  down: 0.83,
  home: 0.91,
} as const;

/** One movement: a pallet from a station to a slot or back. */
export interface CraneMove {
  slot: number;
  inbound: boolean;
  itemId: string | null;
  /** Slot it starts beside, or null for the output station. */
  start: number | null;
}

export interface CranePose {
  /** Along the aisle; the mast never leaves its rail. */
  z: number;
  /** Height of the fork tops. */
  y: number;
  /** Reach of the forks across the aisle. */
  x: number;
  load: [number, number, number];
  /** The pallet is on the forks. */
  carrying: boolean;
  /** The pallet has been put down where it was going. */
  placed: boolean;
}

export const newPose = (): CranePose => ({
  z: 0,
  y: BASE,
  x: 0,
  load: [0, 0, 0],
  carrying: false,
  placed: false,
});

/**
 * Crane and pallet at share `p` of a movement. A pure function of the two: the crane travels with the forks drawn in,
 * reaches under the pallet, lifts, draws back, carries, reaches, lowers and draws back.
 */
export function craneAt(w: WarehouseDef, m: CraneMove, p: number, out: CranePose): CranePose {
  const end = (w.bays * BAY) / 2;
  const slot = slotPosition(w, m.slot);
  const station = { x: (m.inbound ? -1 : 1) * RACK_X, y: BED_Y, z: end + AT_CRANE };
  const [src, dst] = m.inbound ? [station, slot] : [slot, station];
  const begin = m.start === null ? { y: BED_Y, z: end + AT_CRANE } : slotPosition(w, m.start);

  const to = during(p, 0, STEPS.go);
  const carry = during(p, STEPS.back, STEPS.carry);
  const raised = during(p, STEPS.reach, STEPS.lift) - during(p, STEPS.set, STEPS.down);
  out.z = begin.z + (src.z - begin.z) * to + (dst.z - src.z) * carry;
  out.y = begin.y + (src.y - begin.y) * to + (dst.y - src.y) * carry + raised * LIFT;
  out.x =
    src.x * (during(p, STEPS.go, STEPS.reach) - during(p, STEPS.lift, STEPS.back)) +
    dst.x * (during(p, STEPS.carry, STEPS.set) - during(p, STEPS.down, STEPS.home));

  out.carrying = p >= STEPS.reach && p < STEPS.down;
  out.placed = p >= STEPS.down;
  if (out.carrying) out.load[0] = out.x;
  else out.load[0] = out.placed ? dst.x : src.x;
  out.load[1] = out.carrying ? out.y : out.placed ? dst.y : src.y;
  out.load[2] = out.carrying ? out.z : out.placed ? dst.z : src.z;
  // Pallets roll up to the crane, and away from it.
  if (m.inbound && !out.carrying && !out.placed)
    out.load[2] += (AT_END - AT_CRANE) * (1 - during(p, 0, STEPS.go * 0.9));
  if (!m.inbound && out.placed) out.load[2] += (AT_END - AT_CRANE) * during(p, STEPS.home - 0.02, 1);
  return out;
}

/** Movement number `n` of a storage system, as far as the last message tells. */
function moveNumber(live: WarehouseLive, n: number): CraneMove | null {
  const { crane, recent } = live;
  if (n === crane.move)
    return crane.busy
      ? {
          slot: crane.slot,
          inbound: crane.direction === 'INBOUND',
          itemId: crane.itemId,
          start: crane.start,
        }
      : null;
  const done = recent[crane.move - 1 - n];
  const before = recent[crane.move - n];
  if (!done) return null;
  return {
    slot: done.slot,
    inbound: done.direction === 'INBOUND',
    itemId: done.itemId,
    start: before?.direction === 'INBOUND' ? before.slot : null,
  };
}

/** Seconds between live messages. */
const STEP = 0.55;

/**
 * Where the crane is in the movements the simulation reports. It fills in between messages, finishes a movement before
 * it begins the next, and never runs ahead.
 */
export class CraneClock {
  /** Movements done, plus the share of the present one. */
  at = Number.NaN;
  move: CraneMove | null = null;
  p = 1;
  private target = 0;
  private rate = 0;
  private seen: unknown = null;

  advance(live: WarehouseLive, dt: number, running: boolean): void {
    if (live !== this.seen) {
      this.seen = live;
      this.target = live.crane.move + (live.crane.busy ? Math.min(0.999, live.crane.progress) : 0);
      // First message, a new day, or too far behind.
      if (!(this.at <= this.target && this.target - this.at < 4)) this.at = this.target;
      this.rate = (this.target - this.at) / STEP;
    }
    if (running && this.at < this.target) this.at = Math.min(this.target, this.at + this.rate * dt);
    const n = Math.floor(this.at);
    this.p = this.at - n;
    this.move = moveNumber(live, n);
    if (this.move) return;
    // Nothing under way: it stands where the last movement ended.
    this.move = moveNumber(live, n - 1);
    this.p = 1;
  }
}
