import type {
  AlarmDto,
  AnalyticsDto,
  BatchDetailDto,
  BatchPage,
  FlowEventDto,
  FlowSample,
  LiveState,
  MachineDetailDto,
  ServerMessage,
} from '@twin/shared';
import type { FastifyInstance } from 'fastify';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { createDb, type Db } from '../src/db';
import { Runtime } from '../src/runtime';

const dir = mkdtempSync(join(tmpdir(), 'twin-'));
const url = `file:${join(dir, 'test.db').replaceAll('\\', '/')}`;
let db: Db;
let runtime: Runtime;
let app: FastifyInstance;

beforeAll(async () => {
  execSync('node prisma/migrate.mjs', {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
  db = createDb(url);
  runtime = new Runtime(db, (m, e) => {
    throw new Error(`${m}: ${String(e)}`);
  });
  await runtime.init();
  app = await buildApp(runtime);
  for (const [id, m] of Object.entries(runtime.engine.state.machines)) {
    if (!['RUNNING', 'IDLE'].includes(m.status)) runtime.engine.recoverMachine(id);
  }
  await runtime.commit();
});

afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

async function call<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
  status = 200,
): Promise<T> {
  const res = await app.inject({ method, url: path, ...(body ? { payload: body } : {}) });
  expect(res.statusCode, `${method} ${path}: ${res.body.slice(0, 200)}`).toBe(status);
  return res.json() as T;
}
const advance = async (minutes: number) => {
  runtime.engine.runFor(minutes);
  await runtime.commit();
};

describe('read endpoints', () => {
  it.each([
    '/api/health',
    '/api/factory',
    '/api/buildings',
    '/api/floors',
    '/api/departments',
    '/api/lines',
    '/api/machines',
    '/api/oee',
    '/api/insights',
    '/api/alarms',
    '/api/maintenance',
    '/api/inventory',
    '/api/inventory/movements',
    '/api/warehouses',
    '/api/routes',
    '/api/layout',
    '/api/simulation',
    '/api/scenarios',
    '/api/scenarios/runs',
    '/api/flow',
    '/api/flow/history?range=240',
    '/api/flow/events',
    '/api/flow/jobs?machineId=WVG-01',
    '/api/batches',
    '/api/materials',
  ])('%s', async (path) => {
    expect(await call('GET', path)).toBeTruthy();
  });

  it('serves analytics for every scope type from stored records', async () => {
    for (const [type, id] of [
      ['site', 'site'],
      ['building', 'F2'],
      ['department', 'WVG'],
      ['department', 'WH1'],
      ['line', 'L-WVG-A'],
      ['machine', 'WVG-01'],
    ]) {
      const a = await call<AnalyticsDto>('GET', `/api/analytics?type=${type}&id=${id}&range=240`);
      expect(a.series.length).toBeGreaterThan(5);
      expect(a.rangeMin).toBe(240);
      if (id !== 'WH1') {
        expect(a.kpis.oee).toBeGreaterThan(0.3);
        expect(a.kpis.oee).toBeCloseTo(a.kpis.availability * a.kpis.performance * a.kpis.quality);
        expect(a.kpis.output).toBeCloseTo(a.series.reduce((n, p) => n + p.output, 0));
      }
    }
    await call('GET', '/api/analytics?type=machine&id=NOPE', undefined, 404);
    await call('GET', '/api/analytics?range=99999', undefined, 400);
  });
});

describe('demonstration journey', () => {
  it('select -> fail -> alarm -> impact -> acknowledge -> recover -> resume', async () => {
    const id = 'WVG-02';
    const before = await call<MachineDetailDto>('GET', `/api/machines/${id}`);
    expect(before.production.length).toBeGreaterThan(10);

    await call('POST', `/api/machines/${id}/actions`, { action: 'fail' });
    await advance(20);

    const failed = await call<MachineDetailDto>('GET', `/api/machines/${id}`);
    expect(failed.live.status).toBe('FAULT');
    expect(failed.live.rate).toBe(0);
    expect(failed.live.oee).toBeLessThan(before.live.oee);
    expect(failed.production.at(-1)!.total).toBe(0);

    const open = (await call<AlarmDto[]>('GET', '/api/alarms?status=ACTIVE')).find(
      (a) => a.machineId === id && a.severity === 'CRITICAL',
    )!;
    expect(open.description).toContain('Weaving machine stopped');

    await call('POST', `/api/alarms/${open.id}/acknowledge`);
    expect((await call<MachineDetailDto>('GET', `/api/machines/${id}`)).live.status).toBe('FAULT');

    await call('POST', `/api/machines/${id}/actions`, { action: 'recover' });
    expect(runtime.engine.machine(id).status).not.toBe('FAULT');
    // It may have to wait for material, like any other machine.
    for (let k = 0; k < 30 && runtime.engine.machine(id).status !== 'RUNNING'; k++) await advance(1);
    await advance(15);
    const after = await call<MachineDetailDto>('GET', `/api/machines/${id}`);
    expect(['RUNNING', 'IDLE']).toContain(after.live.status);
    expect(after.production.at(-1)!.total).toBeGreaterThan(0);
    expect(after.alarms.find((a) => a.id === open.id)!.status).toBe('RESOLVED');
    expect(after.downtime[0]!.endMinute! - after.downtime[0]!.startMinute).toBeCloseTo(20);
  });

  it('rejects invalid commands', async () => {
    await call('POST', '/api/machines/WVG-02/actions', { action: 'explode' }, 400);
    await call('POST', '/api/machines/NOPE/actions', { action: 'fail' }, 404);
    await call('POST', '/api/machines/WVG-04/actions', { action: 'recover' }, 409);
  });
});

describe('doors', () => {
  it('simulates a door fault and its recovery, and refuses what makes no sense', async () => {
    const down = await call<{ id: string; state: string }>('POST', '/api/doors/F1-E/actions', {
      action: 'fault',
    });
    expect(down).toMatchObject({ id: 'F1-E', state: 'FAULT' });
    await call('POST', '/api/doors/F1-E/actions', { action: 'fault' }, 409);
    const flow = await call<LiveState['flow']>('GET', '/api/flow');
    expect(flow.doors.find((d) => d.id === 'F1-E')!.state).toBe('FAULT');
    expect(flow.balance.length).toBeGreaterThan(0);
    const up = await call<{ state: string }>('POST', '/api/doors/F1-E/actions', { action: 'recover' });
    expect(up.state).not.toBe('FAULT');
    await call('POST', '/api/doors/F1-E/actions', { action: 'recover' }, 409);
    await call('POST', '/api/doors/NOPE/actions', { action: 'fault' }, 404);
    await call('POST', '/api/doors/F1-E/actions', { action: 'open' }, 400);
  });
});

describe('maintenance', () => {
  it('creates, edits, starts and completes a task', async () => {
    const task = await call<{ id: string }>(
      'POST',
      '/api/maintenance',
      {
        machineId: 'DRY-01',
        title: 'Check',
        type: 'INSPECTION',
        dueMinute: runtime.engine.state.t + 600,
        durationMin: 10,
      },
      201,
    );
    expect(await call('PATCH', `/api/maintenance/${task.id}`, { notes: 'bring tools' })).toMatchObject({
      notes: 'bring tools',
    });
    await call('POST', `/api/maintenance/${task.id}/start`);
    expect(runtime.engine.machine('DRY-01').status).toBe('MAINTENANCE');
    expect(await call('POST', `/api/maintenance/${task.id}/complete`)).toMatchObject({ status: 'COMPLETED' });
    expect(runtime.engine.machine('DRY-01').status).toBe('RUNNING');
    await call(
      'POST',
      '/api/maintenance',
      { machineId: 'NOPE', title: 'x', type: 'INSPECTION', dueMinute: 1, durationMin: 1 },
      404,
    );
  });
});

describe('layout', () => {
  it('saves a valid move, rejects an overlap, resets', async () => {
    const get = async (id: string) =>
      (await call<{ machineId: string; x: number }[]>('GET', '/api/layout')).find((p) => p.machineId === id)!
        .x;
    await call('PUT', '/api/layout', { placements: [{ machineId: 'WVG-06', x: 6.5, z: -2, rotation: 0 }] });
    expect(await get('WVG-06')).toBe(6.5);
    const bad = await call<{ issues: { kind: string }[] }>(
      'PUT',
      '/api/layout',
      { placements: [{ machineId: 'WVG-06', x: -2.5, z: -2, rotation: 0 }] },
      422,
    );
    expect(bad.issues[0]!.kind).toBe('OVERLAP');
    expect(await get('WVG-06')).toBe(6.5);
    await call('DELETE', '/api/layout?floorId=F2-2');
    expect(await get('WVG-06')).toBe(6);
  });
});

describe('routes', () => {
  it('validates and resets custom product routes', async () => {
    const r = await call<{ isCustom: boolean }>('PUT', '/api/routes/coil', {
      streams: [{ name: 'Tape', steps: ['yarn', 'weaving'] }],
      tail: ['packing'],
    });
    expect(r.isCustom).toBe(true);
    await call(
      'PUT',
      '/api/routes/coil',
      { streams: [{ name: 'T', steps: ['nope'] }], tail: ['packing'] },
      400,
    );
    await call(
      'PUT',
      '/api/routes/coil',
      { streams: [{ name: 'T', steps: ['packing'] }], tail: ['packing'] },
      400,
    );
    expect((await call<{ isCustom: boolean }>('DELETE', '/api/routes/coil')).isCustom).toBe(false);
  });
});

describe('material flow', () => {
  const firstOf = async (query: string) => {
    const page = await call<BatchPage>('GET', `/api/batches?${query}`);
    expect(page.batches.length).toBeGreaterThan(0);
    return page.batches[0]!;
  };

  it('finds batches by id, status, material, product and department', async () => {
    const any = await firstOf('status=WAITING');
    expect(any.status).toBe('WAITING');
    expect(await firstOf(`search=${any.id}`)).toMatchObject({ id: any.id });
    expect(await firstOf(`search=${any.id.toLowerCase().slice(-9)}`)).toBeTruthy();
    expect((await firstOf('material=DYED_TAPE')).material).toBe('DYED_TAPE');
    expect((await firstOf('product=metal')).product).toBe('metal');
    expect((await firstOf('departmentId=DYE')).departmentId).toBe('DYE');
    expect((await call<BatchPage>('GET', '/api/batches?search=NOTHING')).total).toBe(0);
    await call('GET', '/api/batches?status=LOST', undefined, 400);
    await call('GET', '/api/batches/hello', undefined, 400);
    await call('GET', '/api/batches/BATCH-2026-999999', undefined, 404);
  });

  it('traces a packed pallet back to raw material, and yarn forward to what it became', async () => {
    const pallet = await firstOf('material=PACKAGED_ZIPPER&status=IN_STORAGE');
    const back = await call<BatchDetailDto>('GET', `/api/batches/${pallet.id}`);
    expect(back.batch.id).toBe(pallet.id);
    expect(back.active).toBe(true);
    const ids = new Set(back.nodes.map((n) => n.batch.id));
    const made = new Set(back.nodes.filter((n) => n.level < 0).map((n) => n.batch.material));
    // All the way: the newest pallet is young enough for its yarn to be on record.
    for (const m of ['INSPECTED_ZIPPER', 'ZIPPER_CHAIN', 'SLIDER', 'DYED_TAPE', 'WOVEN_TAPE', 'YARN'])
      expect(made).toContain(m);
    for (const l of back.links) if (ids.has(l.parentId)) expect(l.quantity).toBeGreaterThan(0);

    const tape = await firstOf('material=WOVEN_TAPE&status=COMPLETED');
    const forward = await call<BatchDetailDto>('GET', `/api/batches/${tape.id}`);
    expect(forward.active).toBe(false);
    expect(forward.batch.location).toContain('Last seen');
    expect(forward.nodes.some((n) => n.level > 0)).toBe(true);
    expect(forward.nodes.some((n) => n.level < 0 && n.batch.material === 'YARN')).toBe(true);
    expect(forward.history.length).toBeGreaterThan(0);
  });

  it('answers for a batch that is used up while its details are being read', async () => {
    const all = Object.values(runtime.engine.state.flow.batches);
    const picked = all.filter((b) => b.status === 'WAITING' || b.status === 'PROCESSING').slice(0, 25);
    const asked = picked.map((b) => call<BatchDetailDto>('GET', `/api/batches/${b.id}`));
    for (let i = 0; i < 400; i++) {
      runtime.engine.step();
      if (i % 20 === 0) await new Promise((r) => setImmediate(r));
    }
    for (const [i, d] of (await Promise.all(asked)).entries()) expect(d.batch.id).toBe(picked[i]!.id);
  });

  it('records each event once, with who, what and how much', async () => {
    await advance(30);
    const list = await call<FlowEventDto[]>('GET', '/api/flow/events?limit=500');
    expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
    const made = list.find((e) => e.type === 'MATERIAL_PRODUCED')!;
    expect(made.machineId).toBeTruthy();
    expect(made.batchId).toMatch(/^BATCH-/);
    expect(made.quantity).toBeGreaterThan(0);
    const mine = await call<FlowEventDto[]>('GET', `/api/flow/events?batchId=${made.batchId}`);
    expect(mine.map((e) => e.type)).toContain('PROCESS_STARTED');
  });

  it('samples the flow for the charts', async () => {
    const s = await call<FlowSample[]>('GET', '/api/flow/history?range=120');
    expect(s.length).toBeGreaterThan(20);
    expect(s.at(-1)!.wipBatches).toBeGreaterThan(0);
    expect(s.every((x, i) => i === 0 || x.t - s[i - 1]!.t === 5)).toBe(true);
  });

  it('keeps the batch tables in step with the engine', async () => {
    await advance(45);
    const rows = await db.materialBatch.findMany({ where: { status: { notIn: ['COMPLETED', 'REJECTED'] } } });
    const active = Object.values(runtime.engine.state.flow.batches).filter((b) => b.status !== 'REJECTED');
    expect(rows.map((r) => r.id).sort()).toEqual(active.map((b) => b.id).sort());
    for (const r of rows) expect(r.status).toBe(runtime.engine.state.flow.batches[r.id]!.status);
    expect(await db.materialInventory.count()).toBeGreaterThan(30);
    expect(await db.billOfMaterials.count()).toBeGreaterThan(30);
  });
});

describe('simulation control', () => {
  it('moves no material while paused', async () => {
    await call('POST', '/api/simulation', { action: 'pause' });
    const before = JSON.stringify(runtime.engine.state);
    runtime.start();
    await new Promise((r) => setTimeout(r, 1300));
    expect(JSON.stringify(runtime.engine.state)).toBe(before);
    await call('POST', '/api/simulation', { action: 'resume' });
    await new Promise((r) => setTimeout(r, 1300));
    await runtime.stop();
    expect(JSON.stringify(runtime.engine.state)).not.toBe(before);
  });

  it('gives a client that connects again the full present state', async () => {
    await app.ready();
    const connect = async () => {
      let resolve!: (m: ServerMessage) => void;
      const first = new Promise<ServerMessage>((r) => (resolve = r));
      const ws = await app.injectWS(
        '/ws',
        {},
        { onInit: (s) => s.on('message', (d: Buffer) => resolve(JSON.parse(d.toString()) as ServerMessage)) },
      );
      const message = await first;
      ws.terminate();
      return message;
    };
    const a = await connect();
    await advance(5);
    const b = await connect();
    expect(b.type).toBe('snapshot');
    expect(b.data.t).toBe(a.data.t + 5);
    expect(b.data.flow.batches.length).toBeGreaterThan(50);
    expect(b.data.flow.transports.every((t) => t.progress >= 0 && t.progress <= 1)).toBe(true);
  });

  it('pauses, resumes and changes speed', async () => {
    expect(await call('POST', '/api/simulation', { action: 'pause' })).toMatchObject({ running: false });
    expect(await call('POST', '/api/simulation', { action: 'resume' })).toMatchObject({ running: true });
    expect(await call('POST', '/api/simulation', { action: 'speed', speed: 5 })).toMatchObject({ speed: 5 });
    await call('POST', '/api/simulation', { action: 'speed', speed: 50 }, 400);
  });

  it('streams a snapshot over WebSocket', async () => {
    await app.ready();
    let resolve!: (m: ServerMessage) => void;
    const first = new Promise<ServerMessage>((r) => (resolve = r));
    const ws = await app.injectWS(
      '/ws',
      {},
      { onInit: (s) => s.on('message', (d: Buffer) => resolve(JSON.parse(d.toString()) as ServerMessage)) },
    );
    const message = await first;
    expect(message.type).toBe('snapshot');
    const data: LiveState = message.data;
    expect(Object.keys(data.machines)).toHaveLength(50);
    expect(data.trend.length).toBeGreaterThan(100);
    ws.terminate();
  });

  it('opens the live feed only to pages from known addresses', async () => {
    const hosted = await buildApp(runtime, { origins: ['https://twin.example.com'], compress: true });
    await hosted.ready();
    const visit = async (origin: string) => {
      let resolve!: (result: string) => void;
      const result = new Promise<string>((r) => (resolve = r));
      const ws = await hosted.injectWS(
        '/ws',
        { headers: { origin } },
        {
          onInit: (s) => {
            s.on('message', () => resolve('open'));
            s.on('close', () => resolve('closed'));
          },
        },
      );
      const outcome = await result;
      ws.terminate();
      return outcome;
    };
    expect(await visit('https://twin.example.com')).toBe('open');
    expect(await visit('http://localhost:4000')).toBe('open');
    expect(await visit('https://twin.example.com.evil.test')).toBe('closed');
    await hosted.close();
  });

  it('survives a restart with the same state', async () => {
    runtime.engine.failMachine('CFM-01');
    await runtime.commit();
    await runtime.stop();
    const again = new Runtime(db);
    await again.init();
    expect(JSON.stringify(again.engine.state)).toBe(JSON.stringify(runtime.engine.state));
    expect(again.engine.machine('CFM-01').status).toBe('FAULT');
  });

  it('resets to the seeded baseline', async () => {
    const before = await db.productionRecord.count();
    await call('POST', '/api/simulation', { action: 'reset' });
    expect(runtime.engine.state.t).toBe(1440);
    expect(await db.productionRecord.count()).toBe(14400);
    expect(before).toBeGreaterThan(14400);
    const active = Object.keys(runtime.engine.state.flow.batches);
    expect(await db.materialBatch.count({ where: { id: { in: active } } })).toBe(active.length);
    expect(await db.flowSample.count()).toBe(288);
  });
});
