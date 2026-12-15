import { ease, mix } from './rig';

/** Simulated minutes to seconds on the screen at normal speed. */
export const SECONDS = 16;

/** Evenly spread between -1 and 1, and always the same for the same numbers. */
export function scatter(a: number, b: number): number {
  let h = Math.imul(a * 374761393 + b * 668265263 + 1274126177, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}
/** The same, but from one side to the other in turn. */
const toSide = (seed: number, n: number) => (n % 2 === 0 ? 1 : -1) * (0.7 + 0.3 * Math.abs(scatter(seed, n)));

/**
 * Looks one way for a while, then another, as people do: between -1 and 1, about every `every` seconds. `sides` goes
 * from one side to the other in turn. It follows from the time alone.
 */
export function glance(seconds: number, seed: number, every: number, sides = false): number {
  const i = Math.floor(seconds / every);
  const of = sides ? toSide : scatter;
  // Not at the same pace every time.
  const late = 0.25 * (1 + scatter(seed + 3, i));
  return mix(of(seed, i - 1), of(seed, i), ease((seconds / every - i - late) / Math.min(0.5, 0.5 / every)));
}
