import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { createDb } from './db';
import { Runtime } from './runtime';

process.env['DATABASE_URL'] ??= 'file:./twin.db';
const port = Number(process.env['PORT'] ?? 4000);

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
});
// Loopback only: this is a local demonstration without authentication.
await app.listen({ port, host: '127.0.0.1' });
runtime.start();
console.log(`Digital twin server: http://localhost:${port}`);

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
