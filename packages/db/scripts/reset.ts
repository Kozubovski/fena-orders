import { sql } from 'drizzle-orm';
import { createDb } from '../src';
import { requireDatabaseUrl } from '../src/env';
import { runMigrations } from '../src/migrate';
import { seedDatabase } from '../src/seed';

const databaseUrl = requireDatabaseUrl();
const { hostname } = new URL(databaseUrl);
if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
  throw new Error(`db:reset is local only, refusing to run against ${hostname}`);
}

const { db, pool } = createDb(databaseUrl);
try {
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema public cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
  const counts = await seedDatabase(db);
  console.log('database reset', counts);
} finally {
  await pool.end();
}
