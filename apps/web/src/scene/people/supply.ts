import type { MachineStatus, PersonStep } from '@twin/shared';
import { processing, statusOf } from '../../store/live';

const STOPPED: ReadonlySet<MachineStatus> = new Set(['FAULT', 'MAINTENANCE', 'OFFLINE']);
