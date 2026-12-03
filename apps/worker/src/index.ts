import { loadRootEnv } from '@fena/shared/node';
import { pino } from 'pino';
import { loadConfig } from './config';

loadRootEnv();
const config = loadConfig();
const logger = pino({ level: config.LOG_LEVEL });

logger.info('worker started');

const keepAlive = setInterval(() => {}, 60_000);

const shutdown = (signal: string) => {
  logger.info({ signal }, 'shutting down');
  clearInterval(keepAlive);
  process.exit(0);
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
