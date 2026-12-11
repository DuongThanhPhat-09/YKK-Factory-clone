import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { createDb } from './db';
import { Runtime } from './runtime';

process.env['DATABASE_URL'] ??= 'file:./twin.db';
const port = Number(process.env['PORT'] ?? 4000);

const db = createDb();
