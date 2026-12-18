import { machineById, type MachineStatus } from '@twin/shared';
import { api } from '../api';
import { snapshots, statusOf, useLive } from '../store/live';
import { say } from '../store/notice';
import { order } from './link';

/** Statuses from which an operator can pause a machine. Faults, maintenance and offline machines are already stopped. */
export const PAUSABLE: ReadonlySet<MachineStatus> = new Set<MachineStatus>(['RUNNING', 'IDLE', 'WARNING']);

/** Machines with a stop button: all but the storage cranes. */
export const controllable = (id: string): boolean => {
  const def = machineById.get(id);
  return def !== undefined && def.stageId !== 'wh';
};

/**
 * What was asked of a machine and is not yet seen in the simulation, with when it was asked. The button moves at once;
 * the simulation follows within a message. A simulation started again forgets it: every machine is as at the start.
 */
const asked = new Map<string, { pause: boolean; at: number; run: number }>();
const PATIENCE_MS = 3000;
/**
 * How long the last thing asked counts over what the simulation says, even where they agree: after quick presses the
 * answers to the earlier ones are still on their way, and would turn the button back and forth.
 */
const HOLD_MS = 300;

/** Whether a machine is paused, or has just been asked to pause. */
export function pausedNow(id: string, now = performance.now()): boolean {
  const status = statusOf(id);
  const a = asked.get(id);
  const seen = a !== undefined && a.pause === (status === 'PAUSED') && now - a.at > HOLD_MS;
  if (a && (seen || now - a.at > PATIENCE_MS || a.run !== snapshots.n)) asked.delete(id);
  else if (a) return a.pause;
  return status === 'PAUSED';
}

/**
 * Pauses or resumes one machine, in the simulation that runs in this browser or on the optional server. Only that
 * machine stops: the factory goes on, and the machine keeps its job where it is.
 */
export function setMachinePaused(id: string, pause: boolean): boolean {
  if (!controllable(id) || pausedNow(id) === pause) return false;
  const status = statusOf(id);
  // A machine that is down for another reason has nothing to pause; one asked to resume a moment ago can be paused.
  if (pause && !PAUSABLE.has(status) && status !== 'PAUSED') {
    say(`${id} is stopped already`);
    return false;
  }
  asked.set(id, { pause, at: performance.now(), run: snapshots.n });
  if (useLive.getState().source === 'browser') order({ action: 'machine', machineId: id, pause });
  else
    api(`/machines/${id}/actions`, { method: 'POST', body: { action: pause ? 'pause' : 'resume' } }).catch(
      () => {
        asked.delete(id);
        say(`${id} could not be ${pause ? 'paused' : 'resumed'}`);
      },
    );
  say(pause ? `Machine paused · ${id}` : `Machine resumed · ${id}`);
  return true;
}

/** The button: pauses a machine that runs, resumes one that is paused. */
export const toggleMachine = (id: string): boolean => setMachinePaused(id, !pausedNow(id));
