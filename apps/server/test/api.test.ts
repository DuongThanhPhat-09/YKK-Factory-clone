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
