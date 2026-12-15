import { buildingById, BUILDINGS, footprintRect, MACHINES, PROFILES } from '@twin/shared';
import { floorY, type Placements, type View } from './views';

/**
 * A move of the camera from one view to another, as a function of time alone: the same at any number of pictures a
 * second. It sets off and comes to rest without a jerk, and when it is sent elsewhere half way it carries its speed on.
 */
export interface Glide {
  seconds: number;
  from: Channels;
  /** Change per second at the start. */
  speed: Channels;
  to: Channels;
  /** Metres the camera rises above the straight way, to pass over what stands there. */
  lift: number;
}
/** The point looked at; then distance (as a logarithm), angle from the vertical and compass direction of the camera. */
type Channels = [number, number, number, number, number, number];

export const SHORTEST_S = 0.6;
export const LONGEST_S = 1.2;

function channels(v: Readonly<View>): Channels {
  const [dx, dy, dz] = [v[0] - v[3], v[1] - v[4], v[2] - v[5]];
  const r = Math.max(1e-3, Math.hypot(dx, dy, dz));
  return [v[3], v[4], v[5], Math.log(r), Math.acos(Math.min(1, Math.max(-1, dy / r))), Math.atan2(dx, dz)];
}

/** Turns by less than half a circle. */
const near = (angle: number, to: number) => angle + Math.round((to - angle) / (2 * Math.PI)) * 2 * Math.PI;

/** Goes from 0 to 1 and back, with neither speed nor acceleration at the ends. */
const hump = (u: number) => 64 * (u * (1 - u)) ** 3;

/** Where the camera is after `t` seconds. */
export function glideAt(g: Glide, t: number, out: View): View {
  const u = Math.min(1, Math.max(0, t / g.seconds));
  const [u3, u4, u5] = [u ** 3, u ** 4, u ** 5];
  const c = (i: number) => {
    const d = g.to[i]! - g.from[i]!;
    const v = g.speed[i]! * g.seconds;
    // The only curve of fifth degree with this start, this speed, and an end at rest.
    return g.from[i]! + v * u + (10 * d - 6 * v) * u3 + (8 * v - 15 * d) * u4 + (6 * d - 3 * v) * u5;
  };
  const r = Math.exp(c(3));
  const [polar, around] = [Math.min(Math.PI - 1e-3, Math.max(1e-4, c(4))), c(5)];
  out[3] = c(0);
  out[4] = c(1);
  out[5] = c(2);
  out[0] = out[3] + r * Math.sin(polar) * Math.sin(around);
  out[1] = out[4] + r * Math.cos(polar) + g.lift * hump(u);
  out[2] = out[5] + r * Math.sin(polar) * Math.cos(around);
  return out;
}

const a: View = [0, 0, 0, 0, 0, 0];
const b: View = [0, 0, 0, 0, 0, 0];
const STEP = 1 / 240;

/** A solid thing on the way, up to the height `top`. */
export interface Solid {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
}
const under = (v: View, s: Solid) => v[0] > s.x0 && v[0] < s.x1 && v[2] > s.z0 && v[2] < s.z1 && v[1] < s.top;

const SAMPLES = 40;
const RISE = 3;
const HIGHEST = 60;

/** How much of the way leads through something. Where it starts or ends does not count: it has to get out, and in. */
function through(g: Glide, solids: readonly Solid[]): number {
  let hits = 0;
  for (const s of solids) {
    if (under(glideAt(g, g.seconds, a), s)) continue;
    let out = !under(glideAt(g, 0, a), s);
    for (let i = 1; i < SAMPLES; i++) {
      const inside = under(glideAt(g, (i / SAMPLES) * g.seconds, a), s);
      if (!inside) out = true;
      else if (out) hits++;
    }
  }
  return hits;
}

/**
 * Plans a move. `moving` is the one under way, `t` seconds in: its speed is carried on. Long ways take longer, within
 * limits, and lead over whatever of `solids` would be in the way.
 */
export function planGlide(
  from: Readonly<View>,
  to: Readonly<View>,
  solids: readonly Solid[] = [],
  moving: { glide: Glide; t: number } | null = null,
  seconds?: number,
): Glide {
  const start = channels(from);
  const end = channels(to);
  // Looked at from straight above there is no direction to turn from or to.
  if (end[4] < 1e-2) end[5] = start[5];
  else if (start[4] < 1e-2) start[5] = end[5];
  end[5] = near(end[5], start[5]);
  const speed: Channels = [0, 0, 0, 0, 0, 0];
  if (moving && moving.t < moving.glide.seconds) {
    const p = channels(glideAt(moving.glide, moving.t, a));
    const q = channels(glideAt(moving.glide, moving.t + STEP, b));
    q[5] = near(q[5], p[5]);
    for (let i = 0; i < 6; i++) speed[i] = (q[i]! - p[i]!) / STEP;
  }
  const way = Math.max(
    Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
    Math.hypot(to[3] - from[3], to[4] - from[4], to[5] - from[5]),
  );
  const g: Glide = {
    seconds: seconds ?? Math.min(LONGEST_S, SHORTEST_S + way / 150),
    from: start,
    speed,
    to: end,
    lift: 0,
  };
  let [best, least] = [0, through(g, solids)];
  for (let lift = RISE; least > 0 && lift <= HIGHEST; lift += RISE) {
    g.lift = lift;
    const hits = through(g, solids);
    if (hits < least) [best, least] = [lift, hits];
  }
  g.lift = best;
  return g;
}

/** Room kept between the camera and what it passes over. */
const CLEAR = 1.2;

/** What stands between the views of two floors: closed buildings, and the machines of the floor that is open. */
export function solidsBetween(target: string | null, placements: Placements): Solid[] {
  const out: Solid[] = BUILDINGS.map((x) => {
    const open = target?.startsWith(x.id) ? floorY(x.id, target) : x.floors.length * x.floorHeight + 2;
    const [w, d] = [x.width / 2 + CLEAR, x.depth / 2 + CLEAR];
    const [cx, cz] = x.position;
    return { x0: cx - w, x1: cx + w, z0: cz - d, z1: cz + d, top: open + CLEAR };
  });
  if (!target) return out;
  const at = buildingById.get(target.slice(0, 2) as 'F1')!;
  const y = floorY(at.id, target);
  for (const m of MACHINES) {
    if (m.floorId !== target) continue;
    const p = placements[m.id] ?? { machineId: m.id, x: m.x, z: m.z, rotation: m.rotation };
    const r = footprintRect(p);
    const [x, z] = at.position;
    out.push({
      x0: r.x0 + x - 0.4,
      x1: r.x1 + x + 0.4,
      z0: r.z0 + z - 0.4,
      z1: r.z1 + z + 0.4,
      top: y + PROFILES[m.type].height + 0.5,
    });
  }
  return out;
}

/** Share of the way after which a floor in another building takes over, while the walls of both are half closed. */
const ACROSS = 0.3;

/**
 * Share of the way after which the next floor is shown. A floor above must not appear while the camera is still below
 * it, and one that is left for the outside stays until the walls have closed around it.
 */
export function revealAt(g: Glide, shown: string | null, target: string | null): number {
  if (target === shown || shown === null) return 0;
  if (target === null) return 1;
  if (target.slice(0, 2) !== shown.slice(0, 2)) return ACROSS;
  if (Number(target.slice(-1)) < Number(shown.slice(-1))) return 0;
  const y = floorY(target.slice(0, 2) as 'F1', target) + 0.8;
  let u = 1;
  for (let i = SAMPLES; i >= 0; i--) {
    if (glideAt(g, (i / SAMPLES) * g.seconds, a)[1] < y) break;
    u = i / SAMPLES;
  }
  return u;
}
