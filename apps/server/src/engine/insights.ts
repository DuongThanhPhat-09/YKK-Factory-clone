import {
  aggregateOee,
  bufferById,
  DEPARTMENTS,
  type Insight,
  MACHINES,
  type MachineDef,
  PROFILES,
  safeDiv,
  type Severity,
  STAGES,
  WAREHOUSES,
} from '@twin/shared';
import type { SimulationEngine } from './engine';
import { addCounters, type Counters, newCounters } from './state';
