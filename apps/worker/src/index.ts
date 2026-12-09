import { createDb } from '@fena/db';
import { loadRootEnv } from '@fena/shared/node';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createTransport } from 'nodemailer';
import { pino } from 'pino';
import { loadConfig } from './config';
import {
  createEmailFailureHandler,
  createEmailsProcessor,
  createOrdersProcessor,
} from './processor';
import { createEmailsQueue, createOrdersQueue, EMAILS_QUEUE, ORDERS_QUEUE } from './queue';
import { relayOutboxBatch, startRelayLoop } from './relay';
import { createSweepSchedulerCheck } from './scheduler';

loadRootEnv();
const config = loadConfig();
const logger = pino({ level: config.LOG_LEVEL });

const { db, pool } = createDb(config.DATABASE_URL);
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const queues = { orders: createOrdersQueue(connection), emails: createEmailsQueue(connection) };
const transport = createTransport({ host: config.SMTP_HOST, port: config.SMTP_PORT });

const checkSweepScheduler = createSweepSchedulerCheck(
  queues.orders,
  config.EXPIRY_SWEEP_INTERVAL_MS,
);
await checkSweepScheduler();

const ordersWorker = new Worker(ORDERS_QUEUE, createOrdersProcessor(db, queues.emails, logger), {
  connection,
  concurrency: 10,
});
ordersWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, name: job?.name, attempts: job?.attemptsMade, err }, 'job failed');
});
ordersWorker.on('error', (err) => logger.error({ err }, 'orders worker error'));

const emailsWorker = new Worker(
  EMAILS_QUEUE,
  createEmailsProcessor(
    db,
    transport,
    { from: config.EMAIL_FROM, failureRate: config.EMAIL_FAILURE_RATE },
    logger,
  ),
  { connection, concurrency: 5 },
);
const onEmailFailed = createEmailFailureHandler(db, logger);
emailsWorker.on('failed', (job, err) => {
  onEmailFailed(job, err).catch((error) =>
    logger.error({ err: error, jobId: job?.id }, 'email failure handler failed'),
  );
});
emailsWorker.on('error', (err) => logger.error({ err }, 'emails worker error'));

const stopRelay = startRelayLoop(
  async () => {
    await checkSweepScheduler();
    return relayOutboxBatch(db, queues, { refundDelayMs: config.REFUND_PROCESSING_DELAY_MS });
  },
  config.OUTBOX_POLL_INTERVAL_MS,
  (result) => {
    if (result.dispatched > 0 || result.failed > 0) {
      logger.info(result, 'outbox relayed');
    }
  },
  (err) => logger.error({ err }, 'scheduler check or outbox relay failed'),
);

logger.info('worker started');

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'shutting down');
  await stopRelay();
  await Promise.all([ordersWorker.close(), emailsWorker.close()]);
  await Promise.all([queues.orders.close(), queues.emails.close()]);
  transport.close();
  await connection.quit();
  await pool.end();
  process.exit(0);
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
