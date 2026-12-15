import type { MachineStatus, PersonStep } from '@twin/shared';
import { processing, statusOf } from '../../store/live';

const STOPPED: ReadonlySet<MachineStatus> = new Set(['FAULT', 'MAINTENANCE', 'OFFLINE']);
/** Whether a machine makes something now: it has a job, and it is not stopped. */
export const produces = (id: string): boolean => processing(id) && !STOPPED.has(statusOf(id));
