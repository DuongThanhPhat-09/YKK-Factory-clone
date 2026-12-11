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

export const BATCH_STATUS: Record<BatchStatus, { label: string; color: string }> = {
  IN_STORAGE: { label: 'In storage', color: '#7486a2' },
  WAITING: { label: 'Waiting', color: CATEGORY.waiting },
  IN_TRANSIT: { label: 'In transit', color: CATEGORY.raw },
  PROCESSING: { label: 'Processing', color: CATEGORY.intermediate },
  COMPLETED: { label: 'Done', color: '#7486a2' },
  REJECTED: { label: 'Rejected', color: CATEGORY.rejected },
  BLOCKED: { label: 'Blocked', color: CATEGORY.waiting },
};
