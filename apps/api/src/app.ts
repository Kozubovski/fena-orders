import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { createDb, type Db } from '@fena/db';
import type { HealthResponse } from '@fena/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { Config } from './config';
import { registerErrorHandling } from './errors';
import { orderRoutes } from './modules/orders/routes';
import { productRoutes } from './modules/products/routes';

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
  }
}

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  const { db, pool } = createDb(config.DATABASE_URL);
  app.decorate('db', db);
  app.decorate('config', config);
  app.addHook('onClose', async () => {
    await pool.end();
  });

  await app.register(cors, { origin: config.CORS_ORIGIN });
  await app.register(swagger, {
    openapi: { info: { title: 'Fena Orders API', version: '0.1.0' } },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.get('/health', async (): Promise<HealthResponse> => ({ status: 'ok' }));
  await app.register(productRoutes);
  await app.register(orderRoutes);

  return app;
}
