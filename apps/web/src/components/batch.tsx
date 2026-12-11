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
