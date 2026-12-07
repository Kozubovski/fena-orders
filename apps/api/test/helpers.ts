import { products } from '@fena/db';
import { seedDatabase } from '@fena/db/seed';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';

export function useTestApp() {
  const context = {} as { app: FastifyInstance };

  beforeAll(async () => {
    context.app = await buildApp(
      loadConfig({
        LOG_LEVEL: 'silent',
        DATABASE_URL: inject('databaseUrl'),
        DEV_TOOLS_ENABLED: 'true',
      }),
    );
  });

  beforeEach(async () => {
    await seedDatabase(context.app.db);
  });

  afterAll(async () => {
    await context.app?.close();
  });

  return context;
}

export async function stockOf(app: FastifyInstance, productId: string): Promise<number> {
  const [product] = await app.db
    .select({ inStock: products.inStock })
    .from(products)
    .where(eq(products.id, productId));
  return product!.inStock;
}
