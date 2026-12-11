import {
  type BatchDto,
  type BatchStatus,
  DEPARTMENTS,
  departmentById,
  type FlowEventType,
  type FlowState,
  machineById,
  materialById,
  MATERIALS,
  type MaterialType,
  PRODUCTS,
} from '@twin/shared';
import { CATEGORY, categoryColor, type FlowFilter } from '../scene/flow/where';
import { useLive } from '../store/live';
import { useUi } from '../store/ui';

export const FLOW_STATE: Record<FlowState, string> = {
  IDLE: 'Idle',
  WAITING_FOR_MATERIAL: 'Waiting for material',
  PROCESSING: 'Processing',
  BLOCKED: 'Output full',
  FAULT: 'Fault',
  MAINTENANCE: 'Maintenance',
  OFFLINE: 'Offline',
};
