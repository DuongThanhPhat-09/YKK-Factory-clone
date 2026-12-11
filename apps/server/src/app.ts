import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import {
  BATCH_STATUSES,
  BOM,
  BUILDINGS,
  DEFAULT_ROUTES,
  DEPARTMENTS,
  departmentById,
  DISCLAIMER,
  FLOW_EVENTS,
  type FlowSample,
  INDEPENDENCE_NOTICE,
  LINES,
  type MachineDetailDto,
  type MachinePlacement,
  machineById,
  MACHINES,
  MATERIAL_TYPES,
  MATERIALS,
  normalizeParams,
  processNodeById,
  type ProductRouteDto,
  safeDiv,
  scenarioById,
  SCENARIOS,
  validateLayout,
  warehouseById,
  WAREHOUSES,
} from '@twin/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import { analytics, resolveScope } from './analytics';
import { batchDetail, type BatchQuery, eventDto, findBatches } from './batches';
import { SimulationError } from './engine/engine';
import { flowLive } from './engine/flow-view';
import { generateInsights } from './engine/insights';
import { compareScenario } from './engine/lab';
import { type Runtime, SPEEDS } from './runtime';

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
type Params = { id: string };
const str = { type: 'string', minLength: 1, maxLength: 200 } as const;

const taskProps = {
  title: str,
  type: { type: 'string', enum: ['PREVENTIVE', 'CORRECTIVE', 'INSPECTION'] },
  dueMinute: { type: 'number' },
  durationMin: { type: 'number', minimum: 1, maximum: 1440 },
  autoStart: { type: 'boolean' },
  notes: { type: 'string', maxLength: 2000 },
} as const;

interface TaskBody {
  machineId: string;
  title: string;
  type: 'PREVENTIVE' | 'CORRECTIVE' | 'INSPECTION';
  dueMinute: number;
  durationMin: number;
  autoStart?: boolean;
  notes?: string;
}

export async function buildApp(
  runtime: Runtime,
  options: { logger?: boolean; webDist?: string } = {},
): Promise<FastifyInstance> {
  const { db } = runtime;
  const app = Fastify({ logger: options.logger ? { level: 'warn' } : false });

  await app.register(cors, { origin: LOCAL_ORIGIN, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  await app.register(websocket);

  app.setErrorHandler((error: Error & { statusCode?: number }, _req, reply) => {
    const status = error instanceof SimulationError ? error.statusCode : (error.statusCode ?? 500);
    if (status >= 500) app.log.error(error);
    return reply.status(status).send({ error: status >= 500 ? 'Internal server error' : error.message });
  });
}
