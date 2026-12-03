import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Db } from './index';

const MIGRATIONS_FOLDER = new URL('../drizzle', import.meta.url).pathname;

export async function runMigrations(db: Db) {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}
