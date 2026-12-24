import { Builder, type Control, type Part, type V3 } from '../kit';
import type { Key } from './motion';
import type { PhaseWindow } from './phases';
import type { Gate } from './quality';

/**
 * Motion of a part around or along its pivot. Spinning and swinging parts run while the machine runs; frequencies are
 * in Hz at normal pace. The others follow the cycle of the machine, which follows the job on the simulation.
 */
export type Motion =
  | { kind: 'spin'; axis: 'x' | 'y' | 'z'; speed: number }
  | { kind: 'slide'; axis: 'x' | 'y' | 'z'; amp: number; hz: number; phase?: number }
  | { kind: 'swing'; axis: 'x' | 'y' | 'z'; amp: number; hz: number; phase?: number }
  | PressMotion
  | { kind: 'track'; keys: Key[] }
  /** Rotation from place to place. */
  | { kind: 'dial'; axis: 'x' | 'y' | 'z'; steps: number }
  | KeyedMotion
  | TurnMotion;

/**
 * Pose at a moment of the machine cycle (`t`, 0..1): offset from the pivot, angle about the motion axis, and whether
 * the part is there at all. Between two keys the pose eases from one to the other; `show` changes at the key.
 */
export interface Keyframe {
  t: number;
  at?: V3;
  angle?: number;
  show?: boolean;
}
/** Doors, lids, loaders, flaps and gates: a fixed sequence of poses in every cycle. */
export interface KeyedMotion {
  kind: 'keys';
  axis: 'x' | 'y' | 'z';
  keys: Keyframe[];
  /** Machine cycles the whole sequence takes; one unless given. */
  period?: number;
  /** The part hangs on the end of an arm: it goes round with it, and turns itself by `ratio` of its angle. */
  arm?: { to: V3; ratio: number };
}
/**
 * Rotation that only happens while the cycle is between `from` and `to`, `turns` full turns each cycle, starting
 * and stopping smoothly. A feed roller turned this way moves exactly as far as the material it feeds.
 */
export interface TurnMotion {
  kind: 'turn';
  axis: 'x' | 'y' | 'z';
  turns: number;
  from: number;
  to: number;
}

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
  /** Material, rather than machinery. It stays in the machine between jobs, like in a real one. */
  material?: boolean;
  /** Only for accepted, or only for rejected goods. Material that is not meant is absent; a mechanism stays at rest. */
  gate?: Gate;
  /** Takes the colour of the batch: that of the present job in the second half of the cycle, the last one's before. */
  tint?: boolean;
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
  /**
   * Marks on rejected goods: one place per place of the reject station (see `MachineModel.slot`), drawn only where
   * something was rejected, from `from` metres along the path on, and turned along it.
   */
  marks?: { from: number };
}

/** Where material enters or leaves a machine, in its own frame, and which way it moves there. */
export interface Port {
  at: V3;
  dir: V3;
  /** Only to be seen from behind the machine. */
  back?: boolean;
}
/** Where material comes in, where it is worked on, and where it goes out. */
export interface Ports {
  input: Port;
  process: V3;
  output: Port;
  /** The work is done under something that hides it from above. */
  under?: boolean;
}

export interface MachineModel {
  fixed: Part[];
  moving: MovingPart[];
  flows: Flow[];
  /** Where the status light stands. */
  beacon: V3;
  /**
   * The operator's stop button that pauses the machine. Found on the first control panel the model builds; a model
   * without one gets a small control box on its operator side (see controlOf).
   */
  control?: Control;
  /** Machine cycles in one job, for models with presses and other parts that follow the job. */
  cycles?: number;
  /** Metres the webs move in each cycle, only while the tools are clear. Without it they run continuously. */
  step?: number;
  /** The same for conveyor belts: the pitch of what they carry, so that nothing slides on its belt. */
  belt?: number;
  /** Share of the cycle in which stepped material, webs and belts move, if not that of a press. */
  feed?: [number, number];
  /** Inspects: what the simulation rejects is picked out. See quality.ts. */
  rejects?: boolean;
  /** Machine seconds per place of the reject station, for machines that run continuously; else a machine cycle. */
  slot?: number;
  /** What the machine does when, as shares of the job or of the machine cycle. */
  phases?: PhaseWindow[];
  /** Vertical indicator showing batch progress, if the machine has one. `pos` is its bottom. */
  progress?: { pos: V3; height: number };
  ports?: Ports;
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
export const loose = (f: (b: Builder) => unknown): Part[] => {
  const b = new Builder();
  f(b);
  return b.build();
};

interface PartOptions {
  stagger?: number;
  jitter?: number;
  material?: boolean;
  gate?: Gate;
  tint?: boolean;
}

export function moving(
  at: V3 | V3[],
  motion: Motion,
  f: (b: Builder) => unknown,
  { stagger = 0, jitter = 0, material = false, gate, tint = false }: PartOptions = {},
): MovingPart {
  const pivots = (Array.isArray(at[0]) ? at : [at]) as V3[];
  return {
    at: pivots,
    motion,
    parts: loose(f),
    stagger,
    jitter,
    ...(material ? { material } : {}),
    ...(gate ? { gate } : {}),
    ...(tint ? { tint } : {}),
  };
}

/** A part that goes through the same poses in every cycle. See `Keyframe`. */
export const keyed = (
  at: V3 | V3[],
  axis: 'x' | 'y' | 'z',
  keys: Keyframe[],
  f: (b: Builder) => unknown,
  { period, arm, ...opts }: PartOptions & Pick<KeyedMotion, 'period' | 'arm'> = {},
): MovingPart =>
  moving(at, { kind: 'keys', axis, keys, ...(period ? { period } : {}), ...(arm ? { arm } : {}) }, f, opts);

/** A shaft that only turns between `from` and `to` in each cycle. See `TurnMotion`. */
export const turning = (
  at: V3 | V3[],
  axis: 'x' | 'y' | 'z',
  turns: number,
  [from, to]: [number, number],
  f: (b: Builder) => unknown,
): MovingPart => moving(at, { kind: 'turn', axis, turns, from, to }, f);

export const port = (at: V3, dir: V3): Port => ({ at, dir });

/** Length of a polyline. */
export const lengthOf = (path: readonly V3[]): number =>
  path.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - path[i]![k]!)), 0);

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
