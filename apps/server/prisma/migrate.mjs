/**
 * Brings the database up to date without losing data. Databases made before migrations existed are first marked
 * as being at the initial version.
 */
import { PrismaClient } from '@prisma/client';
import { execSync } from 'node:child_process';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL ??= 'file:./twin.db';
const cwd = dirname(dirname(fileURLToPath(import.meta.url)));
const prisma = (args) => execSync(`npx prisma ${args}`, { cwd, stdio: 'inherit' });

const db = new PrismaClient();
const rows = await db.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table'");
await db.$disconnect();
const tables = rows.map((r) => r.name);
if (tables.includes('Factory') && !tables.includes('_prisma_migrations'))
  prisma('migrate resolve --applied 0_init');
prisma('migrate deploy');
