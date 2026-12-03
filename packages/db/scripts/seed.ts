import { createDb } from '../src';
import { requireDatabaseUrl } from '../src/env';
import { seedDatabase } from '../src/seed';

const { db, pool } = createDb(requireDatabaseUrl());
try {
  const counts = await seedDatabase(db);
  console.log('seeded', counts);
} finally {
  await pool.end();
}
