import { orders } from '@fena/db';
import { Worker } from 'bullmq';
import { eq, sql } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { requeueStaleEmails } from '../src/email/recover';
import {
  CONFIRMATION_EMAIL_JOB,
  confirmationEmailJobId,
  createEmailsQueue,
  EMAILS_QUEUE,
  refundEmailJobId,
} from '../src/queue';
import { insertPendingOrder, useTestDb } from './helpers';

describe('requeueStaleEmails', () => {
  const ctx = useTestDb();
  let connection: Redis;
  let emails: ReturnType<typeof createEmailsQueue>;

  beforeAll(() => {
    connection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    emails = createEmailsQueue(connection);
  });

  beforeEach(async () => {
    await emails.obliterate({ force: true });
  });

  afterAll(async () => {
    await emails.close();
    await connection.quit();
  });

  const paidOrder = async (minutesAgo: number) => {
    const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: 600 });
    await ctx.db
      .update(orders)
      .set({
        paymentStatus: 'paid',
        status: 'confirmed',
        emailStatus: 'pending',
        paidAt: sql`now() - make_interval(mins => ${minutesAgo})`,
      })
      .where(eq(orders.id, orderId));
    return orderId;
  };

  it('re-enqueues a confirmation email whose job is gone, once', async () => {
    const stale = await paidOrder(20);
    await paidOrder(1);

    expect(await requeueStaleEmails(ctx.db, emails)).toBe(1);
    expect(await requeueStaleEmails(ctx.db, emails)).toBe(0);

    const job = await emails.getJob(confirmationEmailJobId(stale));
    expect(job).toMatchObject({ name: CONFIRMATION_EMAIL_JOB, data: { orderId: stale } });
    expect(await emails.getJobCounts()).toMatchObject({ waiting: 1 });
  });

  it('replaces a finished job when the status is still pending', async () => {
    const orderId = await paidOrder(20);
    const jobId = confirmationEmailJobId(orderId);
    await emails.add(CONFIRMATION_EMAIL_JOB, { orderId }, { jobId, attempts: 1 });
    const workerConnection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    const worker = new Worker(
      EMAILS_QUEUE,
      async () => {
        throw new Error('smtp down');
      },
      { connection: workerConnection },
    );
    await new Promise<void>((resolve) => worker.once('failed', () => resolve()));
    await worker.close();
    await workerConnection.quit();

    expect(await requeueStaleEmails(ctx.db, emails)).toBe(1);
    expect(await (await emails.getJob(jobId))!.getState()).toBe('waiting');
  });

  it('re-enqueues a stuck refund email', async () => {
    const orderId = await paidOrder(30);
    await ctx.db
      .update(orders)
      .set({
        emailStatus: 'sent',
        paymentStatus: 'refunded',
        status: 'refunded',
        refundEmailStatus: 'pending',
        refundedAt: sql`now() - interval '20 minutes'`,
      })
      .where(eq(orders.id, orderId));

    expect(await requeueStaleEmails(ctx.db, emails)).toBe(1);
    expect(await emails.getJob(refundEmailJobId(orderId))).toBeTruthy();
  });
});
