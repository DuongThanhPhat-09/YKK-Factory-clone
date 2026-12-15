import { TABLE } from '@twin/shared';
import type { Anchor } from './anchors';
import { atEase } from './gait';
import { BAG, BODY, BOX, clamp, ease, type Figure, hold, HOLD, mix, reachFor, type Stance } from './rig';
import { glance } from './time';

/* What people do where they stand. All of it begins and ends standing upright. */

/** 0 at both ends of something that takes `all` seconds, 1 in between. */
const during = (x: number, all: number, edge = 0.7) =>
  ease(x / Math.min(edge, all / 2)) * ease((all - x) / Math.min(edge, all / 2));
/** 1 from `a` to `b` seconds, and on its way there and back for `edge` seconds around them. */
const between = (x: number, a: number, b: number, edge = 0.4) =>
  ease((x - a) / edge + 0.5) * ease((b - x) / edge + 0.5);

// ------------------------------------------------------------------ carrying

const ON_TABLE = { x: 0.62, y: TABLE.height + BOX.height / 2 } as const;
/** Share of the time it takes after which the box is in the hands. */
const GRASP = 0.42;

/** Takes the box from the table, or puts it there if `back`. */
export function handling(st: Stance, fig: Figure, u: number, back: boolean): void {
  const k = back ? 1 - u : u;
  const reach = ease(k / 0.38);
  // Up first, then to the body.
  const up = ease((k - 0.45) / 0.36);
  const near = ease((k - 0.52) / 0.42);
  fig.box.set(
    mix(ON_TABLE.x, HOLD.x, near),
    mix(ON_TABLE.y, HOLD.y, up) + Math.sin(Math.PI * clamp((k - 0.45) / 0.5)) * 0.05,
    0,
  );
  fig.held = k > GRASP;
  hold(st, fig.box, BOX.width, reach);
  // Down with the knees as well as with the back.
  const over = ease(k / 0.4) * (1 - ease((k - 0.5) / 0.42));
  const load = ease((k - GRASP) / 0.2);
  st.lean = 0.28 * over - 0.05 * load;
  st.hip.x = -0.07 * over;
  st.hip.y = -0.07 * over;
  st.headPitch = 0.3 * over + 0.08 * reach * (1 - load);
}
/** Walks, or stands, with the box in both hands. */
export function carrying(st: Stance, fig: Figure, walks: boolean): void {
  if (walks) fig.box.y += st.hip.y * 0.8;
  fig.box.z += st.hip.z;
  st.twist *= 0.3;
  // Its weight is in front, so the back is straight, or a little behind.
  if (walks) st.lean -= 0.06;
  hold(st, fig.box, BOX.width, 1);
}

// ------------------------------------------------------------------ looking after a machine

const EYES = 1.62;
const GESTURE_S = 4.6;
/** Looks at something, as far as the neck goes. */
function lookAt(st: Stance, x: number, y: number, z: number, k: number): void {
  const yaw = clamp(Math.atan2(z, x), -0.85, 0.85);
  const pitch = clamp(Math.atan2(EYES - y, Math.hypot(x, z)), -0.35, 0.6);
  st.headYaw = mix(st.headYaw, yaw * 0.85, k);
  st.headPitch = mix(st.headPitch, pitch * 0.75 - st.lean * 0.4, k);
  st.twist -= yaw * 0.2 * k;
}

export function inspecting(st: Stance, x: number, all: number, seed: number, a: Anchor): void {
  const whole = during(x, all, 0.9);
  atEase(st, x, seed, 0.5 * whole);
  // First a look, then what there is to do, and one more look at the end.
  const before = Math.min(1.4, all * 0.14);
  const time = all - before - Math.min(1.1, all * 0.1);
  const n = Math.max(1, Math.round(time / GESTURE_S));
  const each = time / n;
  const i = clamp(Math.floor((x - before) / each), 0, n - 1);
  const c = x - before - i * each;
  const k = c < 0 || c > each ? 0 : during(c, each, 0.9);
  const f = (seed + i) % 2 === 0 ? 1 : 0;
  const side = f === 1 ? 1 : -1;
  const hand = st.arms[f]!;
  const other = st.arms[1 - f]!;
  // Where the hand may go: not into the machine.
  const far = Math.min(0.48, a.edge - 0.1);
  const scan = 0.5 * glance(x, seed, 1.9);
  // Between one thing and the next they look at the machine as a whole.
  const look = (lx: number, ly: number, lz: number) =>
    lookAt(st, mix(a.x, lx, k), mix(a.y, ly, k), mix(a.z + scan, lz, k), whole);
  switch ((seed + i) % 4) {
    case 0: // looks it over, a hand on the hip
      look(a.x, a.y + 0.25 * glance(x, seed + 2, 2.3), a.z + 1.1 * scan);
      reachFor(other, 0.02, 1.0, -side * 0.21, k, 1);
      break;
    case 1: {
      // works at a panel: from one key to the next, and a press on each
      const beat = c / 0.8;
      const press = Math.max(0, Math.sin(2 * Math.PI * beat - 1.2)) ** 2;
      const pz = side * 0.12 + 0.07 * glance(c, seed + 7, 0.8);
      reachFor(hand, far - 0.05 + 0.045 * press, 1.24 + 0.045 * glance(c, seed + 8, 0.8), pz, k);
      st.lean = 0.09 * k;
      st.twist += side * 0.12 * k;
      look(far, 1.22, pz);
      break;
    }
    case 2: // bends down to look closer, a hand on the knee
      st.lean = 0.42 * k;
      st.hip.x = -0.1 * k;
      st.hip.y -= 0.075 * k;
      look(a.x * 0.8, a.y - 0.35, a.z * 0.6 + 0.5 * scan);
      reachFor(other, 0.2, 0.62, -side * 0.11, k);
      reachFor(
        hand,
        far,
        0.98 + 0.03 * glance(x, seed + 4, 1.3),
        side * 0.17,
        k * between(c, 1.3, each - 1.1, 0.8),
      );
      break;
    default: {
      // shows, or feels, where something runs
      const y = clamp(a.y + 0.06, 1.05, 1.5);
      const z = side * 0.16 + 0.1 * glance(x, seed + 6, 1.6);
      reachFor(hand, far, y, z, k);
      st.lean = 0.05 * k;
      st.twist += side * 0.16 * k;
      look(far + 0.1, y, z);
    }
  }
}

// ------------------------------------------------------------------ packing

/** A carton on the packing table. */
export const CARTON = { width: 0.44, height: 0.27, depth: 0.32 } as const;
/** Where products lie before they are packed, as seen by those who pack. */
export const TRAY = { x: 0.62, y: TABLE.height + 0.07, z: 0.46 } as const;
/** Where they are in the carton, and at what somebody looks closely. */
const PACKED = { x: 0.62, y: TABLE.height + 0.045, z: -0.03 } as const;
const CHEST = { x: 0.4, y: 1.17, z: 0.03 } as const;
/** How far the carton is moved aside when it is done. */
const ASIDE = -0.36;
const PACK_S = 15;
const RIM = TABLE.height + CARTON.height;

/** Points in time and space between which something moves: seconds, x, y, z. */
type Track = readonly (readonly [number, number, number, number])[];
function follow(track: Track, c: number, out: { x: number; y: number; z: number }): void {
  let i = 1;
  while (i < track.length - 1 && track[i]![0] < c) i++;
  const a = track[i - 1]!;
  const b = track[i]!;
  const u = ease((c - a[0]) / (b[0] - a[0]));
  out.x = mix(a[1], b[1], u);
  out.y = mix(a[2], b[2], u);
  out.z = mix(a[3], b[3], u);
}
/**
 * One round, when the machine beside the table has made something: the product comes onto the tray from the machine's
 * side, is taken up and looked at, and put into the carton. The flaps are pressed down and the full carton is pushed
 * aside onto the line, and the next, empty one is pulled in. Then the packer stands ready for the next product. While
 * the machine makes nothing, there is nothing to pack: the packer stands ready, and now and then looks over at it.
 * Whether a round has a product is decided as it begins (see Supply), so a round is never broken off half way. It is
 * a picture of packing: no stock is counted by it.
 */
const PRODUCT: Track = [
  [0, TRAY.x, TRAY.y, TRAY.z + 0.15],
  [0.8, TRAY.x, TRAY.y, TRAY.z],
  [1.0, TRAY.x, TRAY.y, TRAY.z],
  [1.5, TRAY.x - 0.06, TRAY.y + 0.2, TRAY.z - 0.08],
  [2.1, CHEST.x, CHEST.y, CHEST.z],
  [3.5, CHEST.x, CHEST.y, CHEST.z],
  [4.1, PACKED.x, RIM + 0.14, PACKED.z],
  [4.6, PACKED.x, PACKED.y, PACKED.z],
  [PACK_S, PACKED.x, PACKED.y, PACKED.z],
];
const asideAt = (c: number) => ease((c - 5.9) / 0.9) * (1 - ease((c - 7.7) / 0.9));
/** When the full carton is out of the way, the product in it is gone with it. */
const AWAY_S = 7.2;
/** Every round has a product. */
const always = () => true;

export function packingAtRest(fig: Figure): void {
  fig.carton.set(PACKED.x, TABLE.height + CARTON.height / 2, 0);
  fig.bag.set(TRAY.x, TRAY.y, TRAY.z);
  fig.bagTilt = 0;
  fig.bagShown = false;
}
/** `supplied` says whether round `n` of this time at the table has a product to pack. */
export function packing(
  st: Stance,
  fig: Figure,
  x: number,
  all: number,
  supplied: (round: number) => boolean = always,
): void {
  // Whole rounds only, so that everything is back in its place at the end.
  const n = Math.max(1, Math.round(all / PACK_S));
  const p = clamp(x / all) * n * PACK_S;
  const round = Math.min(n - 1, Math.floor(p / PACK_S));
  const has = supplied(round);
  // Without a product, as at the end of a round: ready for the next one.
  const c = has ? p - round * PACK_S : PACK_S;
  const k = during(x, all);
  const off = ASIDE * asideAt(c);
  const { bag } = fig;
  follow(PRODUCT, c, bag);
  // Inside the carton, it goes along with it.
  if (c > 4.6) bag.z += off;
  fig.bagShown = has && c < AWAY_S;
  fig.bagTilt = 0.75 * between(c, 2.1, 3.5, 0.7);
  fig.carton.set(PACKED.x, TABLE.height + CARTON.height / 2, off);

  const [l, r] = st.arms;
  // The right hand has the product; the left one helps to hold it up, and otherwise keeps the carton in place.
  const holds = between(c, 0.85, 4.65, 0.35);
  const helps = between(c, 2.15, 3.45, 0.5);
  const moves = between(c, 5.7, 8.7, 0.5);
  // Flaps down, when it is full.
  const shut = 0.16 * between(c, 4.95, 5.45, 0.4);
  const edge = BAG.width / 2 - 0.02;
  const half = CARTON.width / 2 + 0.015 - 0.05 * (1 - moves) - shut;
  const y = mix(RIM + 0.02, RIM - 0.1, moves);
  const grip = mix(0.35, 1, moves);
  reachFor(
    l,
    mix(PACKED.x - 0.05, bag.x - 0.02, helps),
    mix(y, bag.y - 0.01, helps),
    mix(off - half, bag.z - edge, helps),
    k,
    mix(grip, 0.9, helps),
  );
  reachFor(
    r,
    mix(PACKED.x - 0.05, bag.x - 0.02, holds),
    mix(y, bag.y + 0.02, holds),
    mix(off + half, bag.z + (edge - 0.03) * helps, holds),
    k,
    mix(grip, 0.25 + 0.6 * helps, holds),
  );
  // Body and eyes go with what is being done. Waiting, they look up now and then towards where the products come from.
  const w = mix(0, bag.z, holds) + 0.8 * off * moves;
  const waits = has ? 0 : between(p - round * PACK_S, 3, 11, 2);
  st.lean = mix(0.15, 0.03, helps) * k - 0.08 * waits * k;
  st.twist = -0.55 * w * k;
  st.hip.z = 0.09 * w * k;
  st.hip.roll = -0.05 * w * k;
  st.headYaw = (0.75 * w + 0.35 * waits) * k;
  st.headPitch = (0.4 - 0.3 * waits) * k;
}

// ------------------------------------------------------------------ nothing much

export function idling(st: Stance, x: number, all: number, seed: number): void {
  const k = during(x, all, 1);
  atEase(st, x, seed, k);
  st.headYaw = 0.55 * glance(x, seed, 2.7) * k;
  st.headPitch = (0.04 + 0.08 * glance(x, seed + 1, 3.7)) * k;
  // Their posture changes now and then.
  const way = (Math.floor(x / 9) + seed) % 3;
  const edge = ease((x % 9) / 0.9) * ease((9 - (x % 9)) / 0.9) * k;
  for (let f = 0; f < 2; f++) {
    const side = f === 0 ? -1 : 1;
    // Hands on the hips, or one hand in the other, or just down.
    if (way === 0) reachFor(st.arms[f]!, 0.03, 1.0, side * 0.21, edge, 1);
    else if (way === 1) reachFor(st.arms[f]!, 0.2, 0.93 + 0.012 * side, side * 0.035, edge, 0.5);
  }
}

/** The seat is this far behind, and this high above the floor. */
const SEAT = { back: 0.36, height: 0.46 + 0.1 } as const;
export function resting(st: Stance, x: number, all: number, seed: number): void {
  const k = ease(x / 1.6) * ease((all - x) / 1.6);
  const moving = 4 * k * (1 - k);
  // Leaning on the knees, or sitting up.
  const bent = (seed % 2 === 0 ? 1 : 0.15) * ease((x - 2.4) / 1.2) * ease((all - x - 2.2) / 1.2);
  st.hip.x = -SEAT.back * ease(k * 1.15);
  st.hip.y = (SEAT.height - BODY.pelvis) * k;
  st.lean = 0.5 * moving + (0.08 + 0.36 * bent) * k;
  st.headYaw = 0.45 * glance(x, seed, 3.3) * k;
  st.headPitch = (0.12 + 0.1 * glance(x, seed + 1, 4.1) - 0.16 * bent) * k;
  for (let f = 0; f < 2; f++) {
    const side = f === 0 ? -1 : 1;
    reachFor(st.arms[f]!, 0.16 * bent, mix(0.64, 0.66, bent), side * mix(0.13, 0.05, bent), k, 0.4 * bent);
    st.feet[f]!.yaw *= 1 + 0.6 * k;
  }
}
