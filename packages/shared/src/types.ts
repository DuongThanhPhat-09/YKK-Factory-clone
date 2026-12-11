import type { FlowLive } from './flow';

export const MACHINE_STATUSES = ['RUNNING', 'IDLE', 'WARNING', 'FAULT', 'MAINTENANCE', 'OFFLINE'] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];
