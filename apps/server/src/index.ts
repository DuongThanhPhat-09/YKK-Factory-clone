import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { createDb } from './db';
import { Runtime } from './runtime';

process.env['DATABASE_URL'] ??= 'file:./twin.db';
const port = Number(process.env['PORT'] ?? 4000);
// Loopback unless told otherwise: this is a demonstration without authentication. A host such as Render sets LISTEN_HOST.
const host = process.env['LISTEN_HOST'] ?? '127.0.0.1';
const hosted = host !== '127.0.0.1';
/** Web addresses the app is served from, besides this computer. Render sets the first; a custom domain goes in the second. */
const origins = `${process.env['RENDER_EXTERNAL_URL'] ?? ''},${process.env['ALLOWED_ORIGINS'] ?? ''}`
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter((origin) => origin !== '');

const db = createDb();
const runtime = new Runtime(db, (message, error) => console.error(`[runtime] ${message}`, error));

try {
  await runtime.init();
} catch (error) {
  console.error('Could not open the database. Run "npm run setup" first.\n', error);
  process.exit(1);
}

const app = await buildApp(runtime, {
  logger: true,
  webDist: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  origins,
  compress: hosted,
});
await app.listen({ port, host });
runtime.start();
console.log(`Digital twin server: ${origins[0] ?? `http://localhost:${port}`}`);

let closing = false;
const shutdown = async () => {
  if (closing) return;
  closing = true;
  await runtime.stop();
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
