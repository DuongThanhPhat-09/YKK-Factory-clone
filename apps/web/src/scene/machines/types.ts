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

/**
 * Tool on guides. The pivot is the working face of the tool at its upper limit, so the geometry lies behind it, and
 * the face meets the workpiece exactly at the end of the stroke. See `press`.
 */
export interface PressMotion {
  kind: 'press';
  axis: 'x' | 'y' | 'z';
  /** Travel along the axis; the sign is the direction of the working stroke. */
  stroke: number;
  /** Coordinate of the frame or cylinder the ram comes out of. It has to reach it at any point of the stroke. */
  guide: number;
}

/** One moving part, repeated at each pivot. Copies share geometry and a single draw call per surface. */
export interface MovingPart {
  at: V3[];
  parts: Part[];
  motion: Motion;
  /** Phase added per copy, in radians. */
  stagger: number;
  /** Relative speed difference between copies, so that rows of spools do not turn in unison. */
  jitter: number;
}

/** Items travelling along a polyline. */
export interface Flow {
  parts: Part[];
  path: V3[];
  count: number;
  /** Metres per second. */
  speed: number;
  /** Moves one place per machine cycle instead. */
  stepped?: boolean;
}

export interface MachineModel {
  fixed: Part[];
  moving: MovingPart[];
  flows: Flow[];
  /** Where the status light stands. */
  beacon: V3;
  /** Machine cycles in one job, for models with presses and other parts that follow the job. */
  cycles?: number;
  /** Vertical indicator showing batch progress, if the machine has one. `pos` is its bottom. */
  progress?: { pos: V3; height: number };
}

export const PAINT = {
  white: '#dfe4e8',
  grey: '#8f9ba8',
  slate: '#4b5765',
  blue: '#2a5f9c',
  teal: '#1f7f80',
  green: '#3c7457',
  navy: '#27405f',
  cream: '#cfc8b6',
  orange: '#c8692a',
  yellow: '#dba91b',
};
export const STEEL = '#c3ccd5';
export const IRON = '#59636f';
export const DARK = '#252c35';
export const CHROME = '#e1e7ed';
export const TAPE = '#f1ebdd';
export const PI = Math.PI;

/** Geometry that stands on the floor. */
export const build = (f: (b: Builder) => unknown): Part[] => {
  const b = new Builder(true);
  f(b);
  return b.build();
};
const loose = (f: (b: Builder) => unknown): Part[] => {
  const b = new Builder();
  f(b);
  return b.build();
};

export function moving(
  at: V3 | V3[],
  motion: Motion,
  f: (b: Builder) => unknown,
  { stagger = 0, jitter = 0 } = {},
): MovingPart {
  const pivots = (Array.isArray(at[0]) ? at : [at]) as V3[];
  return { at: pivots, motion, parts: loose(f), stagger, jitter };
}

export const flow = (path: V3[], count: number, speed: number, f: (b: Builder) => unknown): Flow => ({
  path,
  count,
  speed,
  parts: loose(f),
});
/** Items that move one place on per cycle, while the tools are clear, and stand still in between. */
export const stepped = (path: V3[], count: number, f: (b: Builder) => unknown): Flow => ({
  ...flow(path, count, 0, f),
  stepped: true,
});

/**
 * A press whose tool face meets the workpiece at `face` after a stroke of `stroke` along `axis`. The geometry is
 * drawn with the tool face at the origin. `guide` is where the frame starts, behind the tool.
 */
export function press(
  face: V3 | V3[],
  { axis, stroke, guide }: { axis: 'x' | 'y' | 'z'; stroke: number; guide: number },
  f: (b: Builder) => unknown,
): MovingPart {
  const k = { x: 0, y: 1, z: 2 }[axis] as 0 | 1 | 2;
  const rest = (p: V3): V3 => {
    const q: V3 = [...p];
    q[k] -= stroke;
    return q;
  };
  const faces = (Array.isArray(face[0]) ? face : [face]) as V3[];
  return moving(faces.map(rest), { kind: 'press', axis, stroke, guide }, f);
}
