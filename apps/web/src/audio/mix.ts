import type { SoundId } from './synth';

/** Something that can be heard, and where it is in the scene. */
export interface Source {
  id: string;
  sound: SoundId;
  x: number;
  y: number;
  z: number;
  /** 0 to 1. */
  gain: number;
}
export interface Ear {
  x: number;
  y: number;
  z: number;
}

/** Sounds heard at the same time. The browser mixes them all on the processor. */
export const VOICES = 8;
/** Full strength up to this distance, then less with every metre, and nothing beyond the last. */
export const NEAR_M = 7;
export const GONE_M = 70;
/** A sound that is heard already stays until another is this much louder, so that they do not keep changing places. */
const HOLD = 1.3;

/** Strength left at a distance: falls with it, and reaches nothing. */
export function carry(distance: number): number {
  if (distance >= GONE_M) return 0;
  const near = NEAR_M / Math.max(NEAR_M, distance);
  return near * Math.min(1, (GONE_M - distance) / 20);
}

export const loudness = (s: Source, ear: Ear): number =>
  s.gain * carry(Math.hypot(s.x - ear.x, s.y - ear.y, s.z - ear.z));

/** The loudest sources, at most two of them machines that sound alike, so that a row of looms does not fill the mix. */
export function pick(
  sources: readonly Source[],
  ear: Ear,
  held: ReadonlySet<string>,
  most = VOICES,
): Source[] {
  const same = new Map<SoundId, number>();
  return sources
    .map((s) => ({ s, v: loudness(s, ear) * (held.has(s.id) ? HOLD : 1) }))
    .filter((x) => x.v > 0.01)
    .sort((a, b) => b.v - a.v || (a.s.id < b.s.id ? -1 : 1))
    .filter(({ s }) => {
      const n = same.get(s.sound) ?? 0;
      same.set(s.sound, n + 1);
      return n < 2;
    })
    .slice(0, most)
    .map((x) => x.s);
}
