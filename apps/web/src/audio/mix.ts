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
