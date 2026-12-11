import { Builder, type Part, type V3 } from '../kit';
import type { Key } from './motion';

/**
 * Motion of a part around or along its pivot. Spinning and swinging parts run while the machine runs; frequencies are
 * in Hz at normal pace. The others follow the cycle of the machine, which follows the job on the server.
 */
export type Motion =
  | { kind: 'spin'; axis: 'x' | 'y' | 'z'; speed: number }
  | { kind: 'slide'; axis: 'x' | 'y' | 'z'; amp: number; hz: number; phase?: number }
  | { kind: 'swing'; axis: 'x' | 'y' | 'z'; amp: number; hz: number; phase?: number }
  | PressMotion
  | { kind: 'track'; keys: Key[] }
  /** Rotation from place to place. */
  | { kind: 'dial'; axis: 'x' | 'y' | 'z'; steps: number };
