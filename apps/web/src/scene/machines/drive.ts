import type { MachineStatus } from '@twin/shared';
import { machineById } from '@twin/shared';
import { processing, simRunning, simSpeed, statusOf, useLive } from '../../store/live';

/** Animation pace for a status: stopped machines do not move. */
export const PACE: Record<MachineStatus, number> = {
  RUNNING: 1,
  WARNING: 0.55,
  IDLE: 0,
  FAULT: 0,
  MAINTENANCE: 0,
  OFFLINE: 0,
};

/** Statuses in which a machine holds still even with part of a movement left to draw. */
export const STOPPED: ReadonlySet<MachineStatus> = new Set<MachineStatus>([
  'FAULT',
  'MAINTENANCE',
  'OFFLINE',
]);

/** Simulation speed is softened for motion so that 5x stays readable. */
export const visualSpeed = () => (simRunning() ? Math.sqrt(simSpeed()) : 0);

export interface Drive {
  /** Elapsed machine time. It eases toward the target pace, so stops and starts look mechanical. */
  time: number;
  pace: number;
  /** Share of the present job that is shown as done, 0..1. Follows what the server reports. */
  work: number;
  job: string | null;
  /** Where `work` is heading, over 1 while the previous job is still being finished, and how fast. */
  target: number;
  rate: number;
  /** Last live message taken into account, and when the drive was last looked at. */
  seen: unknown;
  at: number;
  /** Jobs drawn to the end, so that machine cycles count on from one job to the next. */
  jobs: number;
}

export const newDrive = (time = 0): Drive => ({
  time,
  pace: 0,
  work: 0,
  job: null,
  target: 0,
  rate: 0,
  seen: null,
  at: -Infinity,
  jobs: 0,
});

/** Whether a job is being drawn: the present one, or the last one being finished after the server moved on. */
export const hasWork = (d: Drive): boolean => d.job !== null || d.target > d.work;

/** Seconds between live messages: a step of the job is drawn over this long. */
const STEP = 0.55;
/** Out of view or disconnected for longer than this: start again from what the server says. */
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
 * Moves `work` toward the progress of the job on the server. It only fills in between two messages: it never runs
 * ahead, and it holds while the simulation is paused or the machine is stopped. Returns false when nothing moved.
 */
export function followJob(d: Drive, id: string, dt: number, now = performance.now()): boolean {
  const live = useLive.getState().live;
  const fresh = now - d.at > STALE_MS;
  d.at = now;
  if (live !== d.seen || fresh) {
    const job = live?.flow.machines[id]?.job ?? null;
    d.seen = live;
    if (fresh || (job && job.id === d.job && job.progress < d.work - 1e-6)) {
      d.target = job?.progress ?? 0;
      d.rate = 0;
      const moved = d.work !== d.target;
      d.work = d.target;
      d.job = job?.id ?? null;
      return moved;
    }
    // The previous job is finished first, then the next one begins.
    if (job?.id === d.job) d.target = job ? job.progress : d.target;
    else d.target = (d.job ? 1 : 0) + (job?.progress ?? 0);
    if (!d.job && job) d.work = 0;
    d.job = job?.id ?? null;
    d.rate = Math.max(0, d.target - d.work) / STEP;
  }
  if (d.work >= d.target || !simRunning() || STOPPED.has(statusOf(id))) return false;
  d.work = Math.min(d.target, d.work + d.rate * dt);
  if (d.work >= 1) {
    d.work -= 1;
    d.target -= 1;
    d.jobs = (d.jobs + 1) % 10000;
  }
  return true;
}

/** Advances the drive from the live state. Returns false when nothing moved. */
export function advanceDrive(d: Drive, id: string, dt: number): boolean {
  const worked = followJob(d, id, dt);
  // Without a job there is nothing to work on, so nothing moves.
  const busy = machineById.get(id)?.stageId === 'wh' || processing(id);
  const target = busy ? PACE[statusOf(id)] * visualSpeed() : 0;
  d.pace += (target - d.pace) * Math.min(1, dt * 2.2);
  if (d.pace < 0.004 && target === 0) {
    d.pace = 0;
    return worked;
  }
  d.time += dt * d.pace;
  return true;
}
