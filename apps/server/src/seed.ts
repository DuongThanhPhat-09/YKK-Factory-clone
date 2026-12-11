/** Rebuilds the demonstration database: plant structure plus one simulated day of history. */
import { createDb, seedStructure } from './db';
import { HISTORY_MIN, Runtime } from './runtime';

process.env['DATABASE_URL'] ??= 'file:./twin.db';
const db = createDb();
let failed = false;
const runtime = new Runtime(db, (message, error) => {
  failed = true;
  console.error(message, error);
});
await seedStructure(db);
await runtime.reset();
const [machines, records, alarms, movements] = await Promise.all([
  db.machine.count(),
  db.productionRecord.count(),
  db.alarm.count(),
  db.warehouseMovement.count(),
]);
console.log(
  `Seeded ${HISTORY_MIN / 60} h of simulated history: ${machines} machines, ${records} production records, ${alarms} alarms, ${movements} warehouse movements.`,
);
await db.$disconnect();
if (failed) process.exit(1);
