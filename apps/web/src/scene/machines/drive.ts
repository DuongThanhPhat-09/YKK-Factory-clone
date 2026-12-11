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
