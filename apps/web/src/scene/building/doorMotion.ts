/**
 * Where the moving parts of each kind of door are, for how far it has travelled (0 closed .. 1 open). Pure functions of
 * the rest pose and the travel: nothing accumulates from frame to frame, so a door is drawn the same however it got
 * there, paused, sped up or reconnected. All in the door's own frame (see DOOR_ROTATION): x out of the building, y up
 * from the floor, z along the wall.
 */
import { DOOR_LEAF_PLANE, SECTIONAL_OVERTRAVEL, SLIDE_LEAF, SLIDE_OVERLAP, SLIDE_TRAVEL } from '@twin/shared';

/** Plane the leaves run in. */
export const FACE = DOOR_LEAF_PLANE;

/** Middle of a sliding leaf along the wall: `side` -1 or 1. Closed, the two overlap a little in the middle. */
export const slidingLeafAt = (side: -1 | 1, travel: number): number =>
  side * (SLIDE_LEAF / 2 - SLIDE_OVERLAP + travel * SLIDE_TRAVEL);

export interface Pose2 {
  /** Out of the building, and up from the floor, of the bottom edge of the part. */
  x: number;
  y: number;
  /** Turn about the wall's axis, inwards from upright. */
  tilt: number;
}

// ----------------------------------------------------------------- rolling shutter

/** Height of one slat of a rolling shutter. */
export const SLAT = 0.2;
/** The drum the curtain winds onto, inside the housing over the opening: how far above the top of the opening the
 * curtain meets it, its radius empty, and how much the radius grows with each turn (a slat's thickness). */
export const DRUM_RISE = 0.3;
export const DRUM_R = 0.12;
const DRUM_GROWTH = 0.035 / (2 * Math.PI);

export const slatsOf = (height: number) => Math.ceil(height / SLAT);

/** The middle of the drum. */
export const drumAt = (height: number): [number, number] => [FACE - DRUM_R, height + DRUM_RISE];

/**
 * Slat `i` (0 at the bottom) of a curtain of `height`: up its guides at the leaf plane, then wound onto the drum. The
 * slats keep their size; the curtain rolls up, it does not shrink.
 */
export function rollingSlat(i: number, travel: number, height: number): Pose2 {
  const s = i * SLAT + travel * height;
  const straight = height + DRUM_RISE;
  if (s <= straight) return { x: FACE, y: s, tilt: 0 };
  // On the drum: a spiral, so each turn lies over the one before. Arc length s' = r0 θ + c θ² / 2.
  const on = s - straight;
  const theta = (-DRUM_R + Math.sqrt(DRUM_R * DRUM_R + 2 * DRUM_GROWTH * on)) / DRUM_GROWTH;
  const r = DRUM_R + DRUM_GROWTH * theta;
  const [cx, cy] = drumAt(height);
  return { x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta), tilt: theta };
}

/** How far out the wound curtain reaches from the middle of the drum, fully open: for the housing to hold it. */
export function drumReach(height: number): number {
  const top = rollingSlat(slatsOf(height) - 1, 1, height);
  const [cx, cy] = drumAt(height);
  return Math.hypot(top.x - cx, top.y - cy) + 0.05;
}

/**
 * The housing of a shutter: a box round the drum that holds the curtain wound fully, its outer face just behind the
 * wall plane. Out and up of its middle, and its size, square.
 */
export function rollingHousing(height: number): { x: number; y: number; size: number } {
  const size = 2 * drumReach(height) + 0.04;
  return { x: -0.01 - size / 2, y: drumAt(height)[1], size };
}

// ----------------------------------------------------------------- sectional door

export const SECTIONS = 5;
/** Radius of the bend of the tracks from upright to level, at the top of the opening. */
export const TRACK_R = 0.6;

/** A point of the track, `p` metres along it from the floor: up at the leaf plane, round the bend, then level inwards. */
export function trackAt(p: number, height: number): [number, number] {
  if (p <= height) return [FACE, p];
  const arc = (Math.PI / 2) * TRACK_R;
  if (p <= height + arc) {
    const a = (p - height) / TRACK_R;
    return [FACE - TRACK_R * (1 - Math.cos(a)), height + TRACK_R * Math.sin(a)];
  }
  return [FACE - TRACK_R - (p - height - arc), height + TRACK_R];
}

/** Length of the track: up, round and far enough in to hold every section when open. */
export const trackLength = (height: number) =>
  height + (Math.PI / 2) * TRACK_R + height + SECTIONAL_OVERTRAVEL + 0.2;

/**
 * The sections of a sectional door: each is hinged to the next, and both hinges of each run in the track. So a section
 * is placed by its lower hinge, and turned towards its upper one, which is where the track is one section's height
 * away in a straight line. On the bend the hinges are closer along the track than a section is long, as they are on a
 * real door: sections stay rigid and joined, they do not stretch.
 */
export function sectionalPoses(travel: number, height: number): Pose2[] {
  const ph = height / SECTIONS;
  const out: Pose2[] = [];
  let p = travel * (height + SECTIONAL_OVERTRAVEL);
  let [x, y] = trackAt(p, height);
  for (let i = 0; i < SECTIONS; i++) {
    // Next hinge: one section's height away, in a straight line, further along the track.
    let [lo, hi] = [p + ph * 0.5, p + ph * 1.6];
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      const [mx, my] = trackAt(mid, height);
      if (Math.hypot(mx - x, my - y) < ph) lo = mid;
      else hi = mid;
    }
    const q = (lo + hi) / 2;
    const [nx, ny] = trackAt(q, height);
    out.push({ x, y, tilt: Math.atan2(-(nx - x), ny - y) });
    [p, x, y] = [q, nx, ny];
  }
  return out;
}
