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
  DOOR_FAULT_IDS,
  type DoorFault,
} from '@twin/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import { analytics, resolveScope } from './analytics';
import { batchDetail, type BatchQuery, eventDto, findBatches } from './batches';
import { SimulationError } from '@twin/shared/engine/engine';
import { flowLive } from '@twin/shared/engine/flow-view';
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
  options: { logger?: boolean; webDist?: string; origins?: readonly string[]; compress?: boolean } = {},
): Promise<FastifyInstance> {
  const { db } = runtime;
  const allowed = new Set(options.origins);
  const isAllowed = (origin: string) => LOCAL_ORIGIN.test(origin) || allowed.has(origin);
  const app = Fastify({ logger: options.logger ? { level: 'warn' } : false });

  await app.register(cors, {
    origin: [LOCAL_ORIGIN, ...allowed],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  // The live feed is repetitive JSON. Compressing it matters once it leaves this computer.
  await app.register(websocket, { options: { perMessageDeflate: options.compress ?? false } });

  app.setErrorHandler((error: Error & { statusCode?: number }, _req, reply) => {
    const status = error instanceof SimulationError ? error.statusCode : (error.statusCode ?? 500);
    if (status >= 500) app.log.error(error);
    return reply.status(status).send({ error: status >= 500 ? 'Internal server error' : error.message });
  });

  // ------------------------------------------------------------ real time
  app.get('/ws', { websocket: true }, (socket, req) => {
    const origin = req.headers.origin;
    if (origin && !isAllowed(origin)) return socket.close(1008, 'origin not allowed');
    // Skip frames for clients that cannot keep up instead of queueing without bound.
    const unsubscribe = runtime.subscribe((message) => {
      if (socket.readyState === socket.OPEN && socket.bufferedAmount < 1_000_000) socket.send(message);
    });
    socket.on('close', unsubscribe);
    socket.on('error', unsubscribe);
  });

  // ------------------------------------------------------------ structure
  app.get('/api/health', async () => ({ ok: true, simMinute: runtime.engine.state.t }));
  app.get('/api/factory', async () => ({
    name: 'YKK Nhon Trach Digital Twin',
    disclaimer: DISCLAIMER,
    notice: INDEPENDENCE_NOTICE,
    buildings: BUILDINGS,
    departments: DEPARTMENTS,
    lines: LINES,
    machines: MACHINES,
    live: runtime.engine.live(runtime, 1).kpis,
  }));
  app.get('/api/buildings', async () => BUILDINGS);
  app.get('/api/floors', async () => BUILDINGS.flatMap((b) => b.floors));
  app.get('/api/departments', async () => DEPARTMENTS);
  app.get('/api/lines', async () => LINES);

  // ------------------------------------------------------------ machines
  app.get('/api/machines', async () =>
    MACHINES.map((m) => ({ ...m, live: runtime.engine.machineLive(m.id) })),
  );

  app.get<{ Params: Params }>('/api/machines/:id', async (req): Promise<MachineDetailDto> => {
    const machine = machineById.get(req.params.id);
    if (!machine) throw new SimulationError('Unknown machine', 404);
    const machineId = machine.id;
    const since = { gt: runtime.engine.state.t - 480 };
    const [production, sensors, alarms, maintenance, states, downtime] = await Promise.all([
      db.productionRecord.findMany({ where: { machineId, simMinute: since }, orderBy: { simMinute: 'asc' } }),
      db.sensorReading.findMany({ where: { machineId, simMinute: since }, orderBy: { simMinute: 'asc' } }),
      db.alarm.findMany({ where: { machineId }, orderBy: { simMinute: 'desc' }, take: 30 }),
      db.maintenanceTask.findMany({ where: { machineId }, orderBy: { dueMinute: 'desc' }, take: 30 }),
      db.machineState.findMany({ where: { machineId }, orderBy: { id: 'desc' }, take: 40 }),
      db.downtimeEvent.findMany({ where: { machineId }, orderBy: { startMinute: 'desc' }, take: 30 }),
    ]);
    return {
      machine,
      live: runtime.engine.machineLive(machineId),
      production: production.map((p) => ({
        t: p.simMinute,
        good: p.goodCount,
        total: p.totalCount,
        energy: p.energyKwh,
        oee: Math.min(1, safeDiv(p.goodCount * p.idealCycleMin, p.plannedMin)),
      })),
      sensors: sensors.map((x) => ({
        t: x.simMinute,
        temperature: x.temperature,
        vibration: x.vibration,
        power: x.power,
      })),
      alarms: alarms as MachineDetailDto['alarms'],
      maintenance: maintenance as MachineDetailDto['maintenance'],
      states: states.map((x) => ({ t: x.simMinute, status: x.status, reason: x.reason })),
      downtime,
    };
  });

  app.post<{ Params: Params; Body: { action: string } }>(
    '/api/machines/:id/actions',
    {
      schema: {
        body: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['fail', 'warn', 'recover', 'offline', 'pause', 'resume'] },
          },
        },
      },
    },
    async (req) => {
      const { id } = req.params;
      const e = runtime.engine;
      if (req.body.action === 'fail') e.failMachine(id);
      else if (req.body.action === 'warn') e.warnMachine(id);
      else if (req.body.action === 'recover') e.recoverMachine(id);
      else if (req.body.action === 'pause') e.pauseMachine(id);
      else if (req.body.action === 'resume') e.resumeMachine(id);
      else e.setOffline(id);
      await runtime.commit();
      return e.machineLive(id);
    },
  );

  // Simulated door faults: they affect only the simulated factory, never any real equipment.
  app.post<{ Params: Params; Body: { action: string; fault?: DoorFault } }>(
    '/api/doors/:id/actions',
    {
      schema: {
        body: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['fault', 'recover'] },
            // Which simulated fault; a motor failure if none is given.
            fault: { type: 'string', enum: DOOR_FAULT_IDS },
          },
        },
      },
    },
    async (req) => {
      const kind = req.body.action === 'fault' ? (req.body.fault ?? 'MOTOR_FAILURE') : null;
      const door = runtime.engine.setDoorFault(req.params.id, kind);
      await runtime.commit();
      return door;
    },
  );

  // ------------------------------------------------------------ analytics
  app.get<{ Querystring: { type?: string; id?: string; range?: number } }>(
    '/api/analytics',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: { type: str, id: str, range: { type: 'number', minimum: 30, maximum: 2880 } },
        },
      },
    },
    async (req) =>
      analytics(runtime, db, req.query.type ?? 'site', req.query.id ?? 'site', req.query.range ?? 240),
  );

  app.get<{ Querystring: { type?: string; id?: string } }>('/api/oee', async (req) => {
    const type = req.query.type ?? 'site';
    const id = req.query.id ?? 'site';
    const scope = resolveScope(type, id);
    const k = runtime.engine.kpis(scope.machines, null);
    return {
      scope: { type, id, name: scope.name },
      windowMin: 60,
      availability: k.availability,
      performance: k.performance,
      quality: k.quality,
      oee: k.oee,
    };
  });

  app.get('/api/insights', async () => generateInsights(runtime.engine));

  // ------------------------------------------------------------ alarms
  app.get<{ Querystring: { status?: string; limit?: number } }>(
    '/api/alarms',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'] },
            limit: { type: 'integer', minimum: 1, maximum: 500 },
          },
        },
      },
    },
    async (req) =>
      db.alarm.findMany({
        ...(req.query.status ? { where: { status: req.query.status } } : {}),
        orderBy: { simMinute: 'desc' },
        take: req.query.limit ?? 200,
      }),
  );
  app.post<{ Params: Params }>('/api/alarms/:id/acknowledge', async (req) => {
    const alarm = runtime.engine.acknowledgeAlarm(req.params.id);
    await runtime.commit();
    return alarm;
  });

  // ------------------------------------------------------------ maintenance
  app.get('/api/maintenance', async () => db.maintenanceTask.findMany({ orderBy: { dueMinute: 'asc' } }));
  app.post<{ Body: TaskBody }>(
    '/api/maintenance',
    {
      schema: {
        body: {
          type: 'object',
          required: ['machineId', 'title', 'type', 'dueMinute', 'durationMin'],
          additionalProperties: false,
          properties: { machineId: str, ...taskProps },
        },
      },
    },
    async (req, reply) => {
      const task = runtime.engine.createTask({ autoStart: false, notes: '', ...req.body });
      await runtime.commit();
      return reply.status(201).send(task);
    },
  );
  app.patch<{ Params: Params; Body: Partial<TaskBody> }>(
    '/api/maintenance/:id',
    { schema: { body: { type: 'object', additionalProperties: false, properties: taskProps } } },
    async (req) => {
      const { machineId: _ignored, ...patch } = req.body;
      const task = runtime.engine.updateTask(req.params.id, patch);
      await runtime.commit();
      return task;
    },
  );
  app.post<{ Params: Params & { action: string } }>('/api/maintenance/:id/:action', async (req) => {
    const { id, action } = req.params;
    if (action === 'start') runtime.engine.startTask(id);
    else if (action === 'complete') runtime.engine.completeTask(id);
    else if (action === 'cancel') runtime.engine.cancelTask(id);
    else throw new SimulationError('Unknown action', 404);
    await runtime.commit();
    return db.maintenanceTask.findUnique({ where: { id } });
  });

  // ------------------------------------------------------------ inventory
  app.get('/api/inventory', async () => {
    const live = runtime.engine.live(runtime, 1).warehouses;
    return live.map((w) => ({ ...w, name: warehouseById.get(w.id)!.name }));
  });
  app.get<{ Querystring: { warehouseId?: string } }>('/api/inventory/movements', async (req) =>
    db.warehouseMovement.findMany({
      ...(req.query.warehouseId ? { where: { warehouseId: req.query.warehouseId } } : {}),
      orderBy: { simMinute: 'desc' },
      take: 100,
    }),
  );
  app.get('/api/warehouses', async () => WAREHOUSES);

  // ------------------------------------------------------------ material flow
  app.get('/api/flow', async () => flowLive(runtime.engine));
  app.get('/api/materials', async () => ({ materials: MATERIALS, billOfMaterials: BOM }));
  app.get<{ Querystring: { range?: number } }>(
    '/api/flow/history',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: { range: { type: 'number', minimum: 30, maximum: 2880 } },
        },
      },
    },
    async (req): Promise<FlowSample[]> => {
      const rows = await db.flowSample.findMany({
        where: { simMinute: { gt: runtime.engine.state.t - (req.query.range ?? 240) } },
        orderBy: { simMinute: 'asc' },
      });
      return rows.map((r) => JSON.parse(r.data) as FlowSample);
    },
  );
  app.get<{ Querystring: { type?: string; machineId?: string; batchId?: string; limit?: number } }>(
    '/api/flow/events',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: [...FLOW_EVENTS] },
            machineId: str,
            batchId: str,
            limit: { type: 'integer', minimum: 1, maximum: 500 },
          },
        },
      },
    },
    async (req) => {
      const { limit, ...where } = req.query;
      const rows = await db.productionEvent.findMany({ where, orderBy: { id: 'desc' }, take: limit ?? 100 });
      return rows.map(eventDto);
    },
  );
  app.get<{ Querystring: { machineId?: string } }>('/api/flow/jobs', async (req) =>
    db.productionJob.findMany({
      ...(req.query.machineId ? { where: { machineId: req.query.machineId } } : {}),
      orderBy: { startMinute: 'desc' },
      take: 50,
    }),
  );
  app.get<{ Querystring: BatchQuery }>(
    '/api/batches',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            search: { type: 'string', maxLength: 40 },
            status: { type: 'string', enum: [...BATCH_STATUSES] },
            material: { type: 'string', enum: [...MATERIAL_TYPES] },
            product: { type: 'string', enum: ['coil', 'vislon', 'metal'] },
            departmentId: str,
            all: { type: 'boolean' },
            limit: { type: 'integer', minimum: 1, maximum: 200 },
          },
        },
      },
    },
    async (req) => findBatches(db, req.query),
  );
  app.get<{ Params: Params }>('/api/batches/:id', async (req) =>
    batchDetail(db, runtime.engine, req.params.id),
  );

  // ------------------------------------------------------------ product routes (visualisation only)
  const parseRoute = (r: {
    id: string;
    name: string;
    disclaimer: string;
    isCustom: boolean;
    definition: string;
  }): ProductRouteDto => ({
    id: r.id,
    name: r.name,
    disclaimer: r.disclaimer,
    isCustom: r.isCustom,
    ...(JSON.parse(r.definition) as Pick<ProductRouteDto, 'streams' | 'tail' | 'color'>),
  });
  app.get('/api/routes', async () => {
    const rows = await db.productRoute.findMany();
    const order = DEFAULT_ROUTES.map((r) => r.id);
    return rows.map(parseRoute).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
  app.put<{ Params: Params; Body: Pick<ProductRouteDto, 'streams' | 'tail'> }>(
    '/api/routes/:id',
    {
      schema: {
        body: {
          type: 'object',
          required: ['streams', 'tail'],
          additionalProperties: false,
          properties: {
            streams: {
              type: 'array',
              minItems: 1,
              maxItems: 6,
              items: {
                type: 'object',
                required: ['name', 'steps'],
                additionalProperties: false,
                properties: { name: str, steps: { type: 'array', minItems: 1, maxItems: 12, items: str } },
              },
            },
            tail: { type: 'array', minItems: 1, maxItems: 12, items: str },
          },
        },
      },
    },
    async (req) => {
      const base = DEFAULT_ROUTES.find((r) => r.id === req.params.id);
      if (!base) throw new SimulationError('Unknown route', 404);
      const { streams, tail } = req.body;
      const steps = [...streams.flatMap((s) => s.steps), ...tail];
      const bad = steps.find((s) => !processNodeById.has(s));
      if (bad) throw new SimulationError(`Unknown process step ${bad}`);
      if (new Set(steps).size !== steps.length)
        throw new SimulationError('A process step may appear only once');
      const row = await db.productRoute.update({
        where: { id: base.id },
        data: { isCustom: true, definition: JSON.stringify({ streams, tail, color: base.color }) },
      });
      return parseRoute(row);
    },
  );
  app.delete<{ Params: Params }>('/api/routes/:id', async (req) => {
    const base = DEFAULT_ROUTES.find((r) => r.id === req.params.id);
    if (!base) throw new SimulationError('Unknown route', 404);
    const row = await db.productRoute.update({
      where: { id: base.id },
      data: {
        isCustom: false,
        definition: JSON.stringify({ streams: base.streams, tail: base.tail, color: base.color }),
      },
    });
    return parseRoute(row);
  });

  // ------------------------------------------------------------ layout
  /** Vehicles have to drive around machines where they stand now. */
  const applyLayout = async () => {
    const rows = await db.factoryLayout.findMany();
    runtime.engine.setLayout(rows);
    return rows;
  };
  app.get('/api/layout', async () => db.factoryLayout.findMany());
  app.put<{ Body: { placements: MachinePlacement[] } }>(
    '/api/layout',
    {
      schema: {
        body: {
          type: 'object',
          required: ['placements'],
          properties: {
            placements: {
              type: 'array',
              maxItems: 500,
              items: {
                type: 'object',
                required: ['machineId', 'x', 'z', 'rotation'],
                additionalProperties: false,
                properties: {
                  machineId: str,
                  x: { type: 'number' },
                  z: { type: 'number' },
                  rotation: { type: 'number' },
                },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const changes = new Map(req.body.placements.map((p) => [p.machineId, p]));
      for (const id of changes.keys())
        if (!machineById.has(id)) throw new SimulationError(`Unknown machine ${id}`);
      const current = await db.factoryLayout.findMany();
      const merged = current.map((c) => changes.get(c.machineId) ?? c);
      const issues = validateLayout(merged);
      if (issues.length > 0) return reply.status(422).send({ error: 'Layout is not valid', issues });
      const defaults = new Map(MACHINES.map((m) => [m.id, m]));
      await db.$transaction(
        [...changes.values()].map((p) => {
          const d = defaults.get(p.machineId)!;
          const isCustom = d.x !== p.x || d.z !== p.z || d.rotation !== p.rotation;
          return db.factoryLayout.update({
            where: { machineId: p.machineId },
            data: { x: p.x, z: p.z, rotation: p.rotation, isCustom },
          });
        }),
      );
      return applyLayout();
    },
  );
  app.delete<{ Querystring: { floorId?: string } }>('/api/layout', async (req) => {
    const targets = MACHINES.filter((m) => !req.query.floorId || m.floorId === req.query.floorId);
    await db.$transaction(
      targets.map((m) =>
        db.factoryLayout.update({
          where: { machineId: m.id },
          data: { x: m.x, z: m.z, rotation: m.rotation, isCustom: false },
        }),
      ),
    );
    return applyLayout();
  });

  // ------------------------------------------------------------ vehicles
  app.get('/api/vehicles', async () => ({
    vehicles: runtime.engine.flow.fleet.live(),
    routes: runtime.engine.flow.fleet.routes(),
  }));

  // ------------------------------------------------------------ simulation control & lab
  app.get('/api/simulation', async () => ({
    running: runtime.running,
    speed: runtime.speed,
    simMinute: runtime.engine.state.t,
    scenario: runtime.engine.state.scenario,
  }));
  app.post<{ Body: { action: string; speed?: number } }>(
    '/api/simulation',
    {
      schema: {
        body: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['start', 'pause', 'resume', 'reset', 'speed'] },
            speed: { type: 'number', enum: [...SPEEDS] },
          },
        },
      },
    },
    async (req) => {
      const { action, speed } = req.body;
      if (action === 'pause') runtime.running = false;
      else if (action === 'start' || action === 'resume') runtime.running = true;
      else if (action === 'speed') {
        if (!speed) throw new SimulationError('speed is required');
        runtime.speed = speed;
      } else {
        await runtime.reset();
        runtime.running = true;
        runtime.speed = 1;
      }
      await runtime.commit();
      return { running: runtime.running, speed: runtime.speed, simMinute: runtime.engine.state.t };
    },
  );

  app.get('/api/scenarios', async () => SCENARIOS);
  app.get('/api/scenarios/runs', async () => {
    const runs = await db.simulationRun.findMany({
      where: { kind: 'SCENARIO' },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return runs.map((r) => JSON.parse(r.result ?? '{}') as unknown);
  });
  app.post<{ Params: Params; Body: { params?: Record<string, unknown> } }>(
    '/api/scenarios/:id/compare',
    async (req) => {
      const result = compareScenario(runtime.engine, req.params.id, req.body?.params ?? {});
      await db.simulationRun.upsert({
        where: { id: result.id },
        create: {
          id: result.id,
          kind: 'SCENARIO',
          scenarioId: result.scenarioId,
          seed: runtime.engine.state.seed,
          simMinute: result.startMinute,
          result: JSON.stringify(result),
        },
        update: { result: JSON.stringify(result) },
      });
      return result;
    },
  );
  app.post<{ Params: Params; Body: { params?: Record<string, unknown> } }>(
    '/api/scenarios/:id/apply',
    async (req) => {
      const def = scenarioById.get(req.params.id);
      if (!def) throw new SimulationError('Unknown scenario', 404);
      runtime.engine.applyScenario(def.id, def.name, normalizeParams(def, req.body?.params ?? {}));
      runtime.running = true;
      await runtime.commit();
      return { scenario: runtime.engine.state.scenario, department: departmentById.get(def.departmentId) };
    },
  );
  app.delete('/api/scenarios/active', async () => {
    runtime.engine.clearScenario();
    await runtime.commit();
    return { scenario: null };
  });

  // ------------------------------------------------------------ built web app (production)
  if (options.webDist && existsSync(options.webDist)) {
    await app.register(fastifyStatic, { root: options.webDist });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith('/api')
        ? reply.status(404).send({ error: 'Not found' })
        : reply.sendFile('index.html'),
    );
  }
  return app;
}
