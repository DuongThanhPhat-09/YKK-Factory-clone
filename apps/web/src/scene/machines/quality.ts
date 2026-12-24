import type { MachineLive } from '@twin/shared';

/*
 * Rejects as they are drawn. The simulation decides what is rejected: it counts the units made and the good ones. Here that
 * count is only turned into mechanisms that act. One drawn reject stands for a number of rejected units, because what
 * is seen in a machine is a sample of what goes through it.
 */

/** Rejected units, in the unit of the machine, that one drawn reject stands for. Only stages that inspect have one. */
export const REJECT_UNIT: Readonly<Record<string, number>> = {
  'sld-insp': 20,
  'wvg-insp': 10,
  'dye-insp': 10,
  'col-insp': 1,
  'vis-insp': 1,
  'met-insp': 1,
  'pck-sort': 5,
};

/** Rejects that can wait to be drawn. More than that at once, and the count is not caught up with. */
const MOST_DUE = 3;
/** Places remembered, counted back from the present one. */
const PLACES = 24;

export interface RejectWatch {
  /** Drawn rejects the simulation's count stands for so far; null until it has been seen. */
  counted: number | null;
  /** How many of them have not been drawn yet. */
  due: number;
  /** Bit k tells whether what came to the reject station k places ago was rejected. */
  bits: number;
  /** The place the machine is at. */
  slot: number | null;
}
export const newWatch = (): RejectWatch => ({ counted: null, due: 0, bits: 0, slot: null });

/** Units rejected since the simulated day started. */
export const rejectedToday = (m: Pick<MachineLive, 'goodToday' | 'totalToday'>): number =>
  Math.max(0, m.totalToday - m.goodToday);

/** Takes a new count from the simulation into account. */
export function countRejects(w: RejectWatch, rejected: number, unit: number): void {
  const n = Math.floor(rejected / unit + 1e-9);
  // First sight, or a new day: start from here, there is nothing to catch up with.
  if (w.counted !== null && n > w.counted) w.due = Math.min(MOST_DUE, w.due + n - w.counted);
  w.counted = n;
}

/** Moves on to place `slot`. Whatever comes to the station now is rejected if a reject is due. */
export function advanceWatch(w: RejectWatch, slot: number): void {
  if (w.slot === null || slot < w.slot || slot - w.slot > PLACES) {
    w.slot = slot;
    w.bits = 0;
    return;
  }
  while (w.slot < slot) {
    w.slot++;
    const bad = w.due > 0 ? 1 : 0;
    w.due -= bad;
    w.bits = ((w.bits << 1) | bad) & ((1 << PLACES) - 1);
  }
}

/** Which goods a part is there for: those that came to the reject station `lag` places ago, if they were (not) bad. */
export interface Gate {
  lag: number;
  bad: boolean;
}
export const passes = (g: Gate, bits: number): boolean => (((bits >> g.lag) & 1) === 1) === g.bad;
