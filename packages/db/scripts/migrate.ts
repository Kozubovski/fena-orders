import { createDb } from '../src';
import { requireDatabaseUrl } from '../src/env';
import { runMigrations } from '../src/migrate';

const { db, pool } = createDb(requireDatabaseUrl());
try {
  await runMigrations(db);
  console.log('migrations applied');
} finally {
  await pool.end();
}
