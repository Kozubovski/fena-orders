import { createDb, orders } from '@fena/db';
import { loadRootEnv } from '@fena/shared/node';
import { and, eq, inArray } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { loadConfig } from '../src/config';
import { createEmailsQueue, REFUND_EMAIL_JOB, type OrderJobData } from '../src/queue';

loadRootEnv();
const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const queue = createEmailsQueue(connection);

const failed = await queue.getFailed();
const idsFor = (refund: boolean) =>
  failed
    .filter((job) => (job.name === REFUND_EMAIL_JOB) === refund)
    .map((job) => (job.data as OrderJobData).orderId);
const confirmationIds = idsFor(false);
const refundIds = idsFor(true);

if (confirmationIds.length > 0) {
  await db
    .update(orders)
    .set({ emailStatus: 'pending' })
    .where(and(inArray(orders.id, confirmationIds), eq(orders.emailStatus, 'failed')));
}
if (refundIds.length > 0) {
  await db
    .update(orders)
    .set({ refundEmailStatus: 'pending' })
    .where(and(inArray(orders.id, refundIds), eq(orders.refundEmailStatus, 'failed')));
}
if (failed.length > 0) {
  await queue.retryJobs({ state: 'failed' });
}
console.log(`Retried ${failed.length} failed email job(s)`);

await queue.close();
await connection.quit();
await pool.end();
