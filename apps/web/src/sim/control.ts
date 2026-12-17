import { machineById, type MachineStatus } from '@twin/shared';
import { api } from '../api';
import { statusOf, useLive } from '../store/live';
import { say } from '../store/notice';
import { order } from './link';
