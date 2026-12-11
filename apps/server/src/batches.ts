import {
  type BatchDetailDto,
  type BatchDto,
  type BatchPage,
  type BatchStatus,
  type FlowEventDto,
  MACHINES,
  type MaterialType,
  type ProductId,
  stagesAfter,
  type TraceLink,
  type TraceNode,
} from '@twin/shared';
import type { MaterialBatch, Prisma, ProductionEvent } from '@prisma/client';
import type { Db } from './db';
import { type SimulationEngine, SimulationError } from './engine/engine';
import { batchDto } from './engine/flow-view';
import type { BatchRt } from './engine/state';

const MAX_DEPTH = 24;
/** Batches followed per step. Every branch keeps its largest contributor before any gets a second one. */
const MAX_PER_STEP = 14;
const FINAL = ['COMPLETED', 'REJECTED'];
const CHUNK = 400;
