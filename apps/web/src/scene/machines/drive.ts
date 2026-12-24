import type { MachineStatus } from '@twin/shared';
import { machineById } from '@twin/shared';
import { pausedNow } from '../../sim/control';
import { processing, simRunning, simSpeed, statusOf, useLive } from '../../store/live';
import { newWatch, type RejectWatch } from './quality';

/** Animation pace for a status: stopped machines do not move. */
export const PACE: Record<MachineStatus, number> = {
  RUNNING: 1,
  WARNING: 0.55,
  IDLE: 0,
  PAUSED: 0,
  FAULT: 0,
  MAINTENANCE: 0,
  OFFLINE: 0,
};

/** Statuses in which a machine holds still even with part of a movement left to draw. */
export const STOPPED: ReadonlySet<MachineStatus> = new Set<MachineStatus>([
  'PAUSED',
  'FAULT',
  'MAINTENANCE',
  'OFFLINE',
]);

/** Simulation speed is softened for motion so that 5x stays readable. */
export const visualSpeed = () => (simRunning() ? Math.sqrt(simSpeed()) : 0);

/** Simulated minutes between two samples when the simulation runs at 30 times real time. */
const BRISK_SAMPLE_MIN = 0.25 / 8;
/**
 * Machine cycles drawn for each one a model counts in a job. At a calmer pace a job takes longer to watch, and the tools
 * make as many strokes more, so that a press works at the same rate on screen. Always a whole number: every job still
 * begins and ends with a cycle.
 */
export const tempo = (): number => {
  const min = useLive.getState().live?.flow.sampleMin;
  return min ? Math.max(1, Math.round(BRISK_SAMPLE_MIN / min)) : 1;
};

export interface Drive {
  /** Elapsed machine time. It eases toward the target pace, so stops and starts look mechanical. */
  time: number;
  pace: number;
  /** Share of the present job that is shown as done, 0..1. Follows what the simulation reports. */
  work: number;
  job: string | null;
  /** The job `work` belongs to: the one before `job` until that has been drawn to its end. */
  drawn: string | null;
  /** Where `work` is heading, over 1 while the previous job is still being finished, and how fast. */
  target: number;
  rate: number;
  /** Last live message taken into account, and when the drive was last looked at. */
  seen: unknown;
  at: number;
  /** Jobs drawn to the end, so that machine cycles count on from one job to the next. */
  jobs: number;
  /** Batch that is being made as drawn, the one made before it, and the one the simulation has moved on to. */
  batch: string | null;
  last: string | null;
  next: string | null;
  rejects: RejectWatch;
}

export const newDrive = (time = 0): Drive => ({
  time,
  pace: 0,
  work: 0,
  job: null,
  drawn: null,
  target: 0,
  rate: 0,
  seen: null,
  at: -Infinity,
  jobs: 0,
  batch: null,
  last: null,
  next: null,
  rejects: newWatch(),
});

/** Seconds between live messages: a step of the job is drawn over this long. */
const STEP = 0.55;
/** Out of view or disconnected for longer than this: start again from what the simulation says. */
const STALE_MS = 2000;

const drives = new Map<string, Drive>();

export function driveOf(id: string): Drive {
  let d = drives.get(id);
  if (!d) {
    // A per-machine starting offset keeps identical machines from moving in lockstep.
    d = newDrive((id.charCodeAt(id.length - 1) % 7) * 1.37);
    drives.set(id, d);
  }
  return d;
}

/**
 * Moves `work` toward the progress of the job on the simulation. It only fills in between two messages: it never runs
 * ahead, and it holds while the simulation is paused or the machine is stopped. Returns false when nothing moved.
 */
export function followJob(d: Drive, id: string, dt: number, now = performance.now()): boolean {
  const live = useLive.getState().live;
  const fresh = now - d.at > STALE_MS;
  d.at = now;
  if (live !== d.seen || fresh) {
    const job = live?.flow.machines[id]?.job ?? null;
    d.seen = live;
    d.next = job?.batchId ?? null;
    if (fresh || (job && job.id === d.drawn && job.progress < d.work - 1e-6)) {
      d.target = job?.progress ?? 0;
      d.rate = 0;
      const moved = d.work !== d.target;
      d.work = d.target;
      d.job = d.drawn = job?.id ?? null;
      d.batch = d.next ?? d.batch;
      return moved;
    }
    // The previous job is finished first, then the next one begins.
    d.job = job?.id ?? null;
    d.drawn ??= d.job;
    const owed = d.drawn !== d.job;
    d.target = (owed ? 1 : 0) + (job?.progress ?? 0);
    // While the previous job is still being finished, what is in the machine belongs to that one.
    if (!owed) d.batch = d.next ?? d.batch;
    d.rate = Math.max(0, d.target - d.work) / STEP;
  }
  if (d.work >= d.target || !simRunning() || STOPPED.has(statusOf(id))) return false;
  d.work = Math.min(d.target, d.work + d.rate * dt);
  if (d.work >= 1) {
    d.work -= 1;
    d.target -= 1;
    d.jobs = (d.jobs + 1) % 10000;
    d.drawn = d.job;
    d.last = d.batch;
    d.batch = d.next;
  }
  return true;
}

/** How fast the pace follows its target, per second: machines start softly; a pause brakes them hard. */
export const EASE = 2.2;
export const BRAKE = 10;

/**
 * Advances the drive from the live state. Returns false when nothing moved. A paused machine keeps its time and its
 * work where they are: it goes on from there, so nothing jumps back or forward.
 */
export function advanceDrive(d: Drive, id: string, dt: number): boolean {
  const worked = followJob(d, id, dt);
  // Without a job there is nothing to work on, so nothing moves. A press of the stop button brakes it at once, with
  // the button and the sound, not a message later.
  const status = pausedNow(id) ? 'PAUSED' : statusOf(id);
  const busy = machineById.get(id)?.stageId === 'wh' || processing(id);
  const target = busy ? PACE[status] * visualSpeed() : 0;
  d.pace += (target - d.pace) * Math.min(1, dt * (status === 'PAUSED' ? BRAKE : EASE));
  if (d.pace < 0.004 && target === 0) {
    d.pace = 0;
    return worked;
  }
  d.time += dt * d.pace;
  return true;
}
