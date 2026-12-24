import { buildingById, type BuildingId } from '@twin/shared';
import { floorY, type View } from './views';

/** The tour as a film: where the camera is and what it looks at, at any second. No state, nothing random. */

export const TOUR_STOPS = [
  'Factory overview',
  'Slider manufacturing',
  'Weaving',
  'Dyeing',
  'Coil fasteners',
  'Plastic fasteners',
  'Metal fasteners',
  'Packing',
  'Automated warehouse',
  'Factory overview',
] as const;

/** A moment of the tour. The floor it belongs to gives its coordinates: from the middle of the floor's surface. */
interface Key {
  /** Seconds since the moment before. */
  s: number;
  stop: number;
  /** Floor the coordinates are measured on; without it they are those of the site. */
  on?: string;
  eye: readonly [number, number, number];
  look: readonly [number, number, number];
  /** Opens this floor, or closes the building. The picture is dark for a blink. */
  open?: string | null;
  /** The view of this stop for people who asked for no movement. */
  best?: true;
}

/** View of the whole site, the same as the camera's own. */
const SITE: Pick<Key, 'eye' | 'look'> = { eye: [-46, 98, 158], look: [2, 0, 8] };

/**
 * Every floor is entered and left over the top of its walls, with the roof off. In between the camera stays at four to
 * five metres: over the machines and the people, under the roof beams.
 */
const KEYS: readonly Key[] = [
  { s: 0, stop: 0, ...SITE, best: true },
  { s: 5, stop: 0, eye: [-58, 84, 140], look: [-12, 0, 6] },
  { s: 7, stop: 1, on: 'F1-1', eye: [-4, 30, 48], look: [-5, 0, 0], open: 'F1-1' },
  { s: 4, stop: 1, on: 'F1-1', eye: [-18, 11, 22], look: [-11, 1.2, -3] },
  { s: 4, stop: 1, on: 'F1-1', eye: [-20, 4.7, 13.4], look: [-11, 1.3, -4] },
  { s: 8, stop: 1, on: 'F1-1', eye: [0, 4.3, 12.2], look: [-1, 1.2, -4], best: true },
  { s: 5, stop: 1, on: 'F1-1', eye: [9.6, 4.6, 8], look: [3, 1.2, -6] },
  { s: 5, stop: 1, on: 'F1-1', eye: [10.5, 12, 18], look: [8, 1, -3] },

  { s: 5, stop: 2, on: 'F2-2', eye: [-22, 22, 38], look: [-5, 0, 0], open: 'F2-2' },
  { s: 4, stop: 2, on: 'F2-2', eye: [-14, 10, 21], look: [-8, 1.2, -4] },
  { s: 4, stop: 2, on: 'F2-2', eye: [-14, 4.6, 11.5], look: [-8, 1.3, -5] },
  { s: 7, stop: 2, on: 'F2-2', eye: [2, 4.2, 9], look: [0, 1.3, -5], best: true },
  { s: 4, stop: 2, on: 'F2-2', eye: [10.6, 4.4, 8.4], look: [6, 1.3, -6] },
  { s: 5, stop: 2, on: 'F2-2', eye: [9, 12, 19], look: [3, 1, -3] },

  { s: 4, stop: 3, on: 'F2-1', eye: [0, 27, 33], look: [-4, 1, -2], open: 'F2-1' },
  { s: 5, stop: 3, on: 'F2-1', eye: [-4, 11, 21.5], look: [-10, 1.4, -5] },
  { s: 4, stop: 3, on: 'F2-1', eye: [-6.2, 4.8, 9.6], look: [-12.6, 1.5, -4.5] },
  { s: 6, stop: 3, on: 'F2-1', eye: [-2.6, 4.4, 6], look: [-6.5, 1.4, -5.5], best: true },
  { s: 5, stop: 3, on: 'F2-1', eye: [8.6, 4.7, 10.5], look: [3, 1.3, -6] },
  { s: 5, stop: 3, on: 'F2-1', eye: [10, 13, 20], look: [5, 1, -3] },

  { s: 5.5, stop: 4, on: 'F3-2', eye: [-32, 22, 38], look: [-14, 0, 0], open: 'F3-2' },
  { s: 4, stop: 4, on: 'F3-2', eye: [-21, 10, 21], look: [-19, 1.2, -5] },
  { s: 4, stop: 4, on: 'F3-2', eye: [-21, 4.6, 8], look: [-18.5, 1.2, -6.5] },
  { s: 6, stop: 4, on: 'F3-2', eye: [-9.5, 4.2, 3.2], look: [-10, 1.2, -6.5], best: true },
  { s: 5, stop: 5, on: 'F3-2', eye: [1.6, 4.4, 1.4], look: [5, 1.5, -7] },
  { s: 5, stop: 5, on: 'F3-2', eye: [10, 4.3, 5.2], look: [12, 1.3, -6.5], best: true },
  { s: 4, stop: 5, on: 'F3-2', eye: [17.4, 4.5, 8], look: [18.5, 1.2, -5] },
  { s: 5, stop: 5, on: 'F3-2', eye: [13, 12, 20.5], look: [12, 1, -4] },

  { s: 4, stop: 6, on: 'F3-1', eye: [-2, 27, 35], look: [-8, 1, -1], open: 'F3-1' },
  { s: 5, stop: 6, on: 'F3-1', eye: [-19, 11, 22], look: [-19, 1.2, 0] },
  { s: 4, stop: 6, on: 'F3-1', eye: [-21, 4.6, 12], look: [-20, 1.3, 0.5] },
  { s: 6, stop: 6, on: 'F3-1', eye: [-9.6, 4.4, 10.6], look: [-13, 1.2, 0], best: true },
  { s: 5, stop: 7, on: 'F3-1', eye: [2.6, 4.8, 12], look: [7, 1.3, -2] },
  { s: 5, stop: 7, on: 'F3-1', eye: [12, 4.6, 12], look: [11, 1.2, 0], best: true },
  { s: 5, stop: 8, on: 'F3-1', eye: [18.6, 4.8, 16.4], look: [23.4, 2.4, 2] },
  { s: 5, stop: 8, on: 'F3-1', eye: [23.8, 5, 17.4], look: [23.8, 3, -4], best: true },
  { s: 6, stop: 8, on: 'F3-1', eye: [23.8, 11.5, 14.5], look: [23.8, 2, -7] },
  { s: 5, stop: 8, on: 'F3-1', eye: [18, 24, 32], look: [16, 1, -2] },

  { s: 3, stop: 9, eye: [70, 44, 60], look: [56, 2, 2], open: null },
  { s: 9, stop: 9, ...SITE },
  { s: 2, stop: 9, ...SITE, best: true },
];

export interface TourPath {
  /** Seconds at which the moments are reached, and the six numbers of the view at each. */
  at: number[];
  views: View[];
  slopes: View[];
  stops: number[];
  opens: { t: number; floorId: string | null }[];
  length: number;
}

/** How far the view of the whole site steps back when the window is narrow, as the camera itself does. */
export const siteScale = (aspect: number) => Math.min(1.8, Math.max(1, 1.6 / aspect));

function place(k: Key, aspect: number): View {
  if (k.on) {
    const id = k.on.slice(0, 2) as BuildingId;
    const [bx, bz] = buildingById.get(id)!.position;
    const y = floorY(id, k.on);
    return [k.eye[0] + bx, k.eye[1] + y, k.eye[2] + bz, k.look[0] + bx, k.look[1] + y, k.look[2] + bz];
  }
  const f = siteScale(aspect);
  const far = k.look.map((v, i) => v + (k.eye[i]! - v) * f);
  return [far[0]!, far[1]!, far[2]!, ...k.look];
}

/**
 * Slopes of a curve through the moments that never swings beyond them (Fritsch and Carlson): the camera can only be
 * between two places that are known to be free.
 */
function slopesOf(at: number[], views: View[]): View[] {
  return views.map((_, i) =>
    [0, 1, 2, 3, 4, 5].map((a) => {
      if (i === 0 || i === views.length - 1) return 0;
      const h0 = at[i]! - at[i - 1]!;
      const h1 = at[i + 1]! - at[i]!;
      const d0 = (views[i]![a]! - views[i - 1]![a]!) / h0;
      const d1 = (views[i + 1]![a]! - views[i]![a]!) / h1;
      if (d0 * d1 <= 0) return 0;
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    }),
  ) as View[];
}

export function tourPath(aspect = 1.6): TourPath {
  const at: number[] = [];
  let t = 0;
  for (const k of KEYS) at.push((t += k.s));
  const views = KEYS.map((k) => place(k, aspect));
  return {
    at,
    views,
    slopes: slopesOf(at, views),
    stops: KEYS.map((k) => k.stop),
    opens: KEYS.flatMap((k, i) => (k.open === undefined ? [] : [{ t: at[i]!, floorId: k.open }])),
    length: t,
  };
}

const spanAt = (p: TourPath, t: number): number => {
  let i = 0;
  while (i < p.at.length - 2 && p.at[i + 1]! <= t) i++;
  return i;
};

export function tourView(p: TourPath, t: number, out: View = [0, 0, 0, 0, 0, 0]): View {
  const i = spanAt(p, t);
  const h = p.at[i + 1]! - p.at[i]!;
  const u = Math.min(1, Math.max(0, (t - p.at[i]!) / h));
  const [u2, u3] = [u * u, u * u * u];
  for (let a = 0; a < 6; a++)
    out[a] =
      (2 * u3 - 3 * u2 + 1) * p.views[i]![a]! +
      (u3 - 2 * u2 + u) * h * p.slopes[i]![a]! +
      (3 * u2 - 2 * u3) * p.views[i + 1]![a]! +
      (u3 - u2) * h * p.slopes[i + 1]![a]!;
  return out;
}

/** The stop that is seen: it changes when the next floor opens, or half way to the next stop on the same floor. */
export function tourStop(p: TourPath, t: number): number {
  const i = spanAt(p, t);
  const [from, to] = [p.at[i]!, p.at[i + 1]!];
  const opens = p.opens.some((o) => o.t === to);
  return p.stops[t >= to || (!opens && t > (from + to) / 2) ? i + 1 : i]!;
}

/** The floor that is open at a moment. */
export function tourFloor(p: TourPath, t: number): string | null {
  let floorId: string | null = null;
  for (const o of p.opens) if (o.t <= t) floorId = o.floorId;
  return floorId;
}

/** The floor that opens next, so that it can be got ready. */
export function tourAhead(p: TourPath, t: number): string | null {
  return p.opens.find((o) => o.t > t && o.floorId !== null)?.floorId ?? null;
}

const DIP = 0.45;
/** How dark the picture is, 0 to 1: it closes just before another floor opens, and comes back after. */
export function tourShade(p: TourPath, t: number): number {
  let shade = 0;
  for (const o of p.opens) {
    const d = t - o.t;
    // Building up the next floor may take a moment: it is dark until a little after.
    shade = Math.max(shade, d < 0 ? 1 + d / DIP : 1 - (d - 0.15) / DIP);
  }
  return Math.min(1, Math.max(0, shade));
}

/** Without movement, for people who asked for that: the best view of each stop, for a few seconds each. */
export const STILL_S = 7;
export const tourStill = (p: TourPath, stop: number): number =>
  p.at[KEYS.findIndex((k) => k.stop === stop && k.best)]!;
