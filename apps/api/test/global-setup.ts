import { createDb } from '@fena/db';
import { runMigrations } from '@fena/db/migrate';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const databaseUrl = container.getConnectionUri();

  const { db, pool } = createDb(databaseUrl);
  await runMigrations(db);
  await pool.end();

  project.provide('databaseUrl', databaseUrl);

  return async () => {
    await container.stop();
  };
}
