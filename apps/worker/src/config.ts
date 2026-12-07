import { z } from 'zod';

const configSchema = z.object({
  DATABASE_URL: z.string().default('postgres://fena:fena@localhost:5432/fena'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  EXPIRY_SWEEP_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
  REFUND_PROCESSING_DELAY_MS: z.coerce.number().int().min(0).default(3000),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  EMAIL_FROM: z.string().default('orders@fena.local'),
  EMAIL_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return configSchema.parse(env);
}
