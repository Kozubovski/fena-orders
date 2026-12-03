import cors from '@fastify/cors';
import type { HealthResponse } from '@fena/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config';

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } });

  await app.register(cors, { origin: config.CORS_ORIGIN });

  app.get('/health', async (): Promise<HealthResponse> => ({ status: 'ok' }));

  return app;
}
