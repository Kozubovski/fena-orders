import { outbox } from '@fena/db';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  CONFIRMATION_EMAIL_JOB,
  confirmationEmailJobId,
  createEmailsQueue,
  createOrdersQueue,
  EXPIRE_ORDER_JOB,
  expireOrderJobId,
  REFUND_EMAIL_JOB,
  refundEmailJobId,
  REFUND_ORDER_JOB,
  refundOrderJobId,
  type Queues,
} from '../src/queue';
import { relayOutboxBatch } from '../src/relay';
import { useTestDb } from './helpers';

const ORDER_ID = '3b2f7c1e-8a4d-4f6b-9c1a-2d5e7f9a0b1c';

describe('relayOutboxBatch', () => {
  const ctx = useTestDb();
  let connection: Redis;
  let queues: Queues;

  beforeAll(() => {
    connection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    queues = { orders: createOrdersQueue(connection), emails: createEmailsQueue(connection) };
  });

  beforeEach(async () => {
    await queues.orders.obliterate({ force: true });
    await queues.emails.obliterate({ force: true });
  });

  afterAll(async () => {
    await queues.orders.close();
    await queues.emails.close();
    await connection.quit();
  });

  it('turns an expiry message into a delayed job and marks it dispatched', async () => {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const [message] = await ctx.db
      .insert(outbox)
      .values({ type: 'order.expiry_scheduled', payload: { orderId: ORDER_ID, expiresAt } })
      .returning();

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 1, failed: 0 });

    const job = await queues.orders.getJob(expireOrderJobId(ORDER_ID));
    expect(job).toMatchObject({ name: EXPIRE_ORDER_JOB, data: { orderId: ORDER_ID } });
    expect(await job!.getState()).toBe('delayed');
    expect(job!.delay).toBeGreaterThan(9 * 60 * 1000);
    expect(job!.delay).toBeLessThanOrEqual(10 * 60 * 1000);

    const [row] = await ctx.db.select().from(outbox).where(eq(outbox.id, message!.id));
    expect(row!.dispatchedAt).not.toBeNull();
  });

  it('does not create duplicate expiry jobs', async () => {
    const payload = { orderId: ORDER_ID, expiresAt: new Date().toISOString() };
    await ctx.db.insert(outbox).values({ type: 'order.expiry_scheduled', payload });
    await relayOutboxBatch(ctx.db, queues);
    await ctx.db.insert(outbox).values({ type: 'order.expiry_scheduled', payload });

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 1, failed: 0 });
    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 0, failed: 0 });
    expect(await queues.orders.getJobCounts()).toMatchObject({ waiting: 1, delayed: 0 });
  });

  it('turns a confirmation email message into one job on the emails queue', async () => {
    const message = { type: 'order.confirmation_email', payload: { orderId: ORDER_ID } };
    await ctx.db.insert(outbox).values([message, message]);

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 2, failed: 0 });

    const job = await queues.emails.getJob(confirmationEmailJobId(ORDER_ID));
    expect(job).toMatchObject({ name: CONFIRMATION_EMAIL_JOB, data: { orderId: ORDER_ID } });
    expect(await queues.emails.getJobCounts()).toMatchObject({ waiting: 1 });
    expect(await queues.orders.getJobCounts()).toMatchObject({ waiting: 0, delayed: 0 });
  });

  it('turns a refund request into one delayed refund job', async () => {
    const message = { type: 'order.refund_requested', payload: { orderId: ORDER_ID } };
    await ctx.db.insert(outbox).values([message, message]);

    expect(await relayOutboxBatch(ctx.db, queues, { refundDelayMs: 3000 })).toEqual({
      dispatched: 2,
      failed: 0,
    });

    const job = await queues.orders.getJob(refundOrderJobId(ORDER_ID));
    expect(job).toMatchObject({ name: REFUND_ORDER_JOB, data: { orderId: ORDER_ID }, delay: 3000 });
    expect(await queues.orders.getJobCounts()).toMatchObject({ delayed: 1, waiting: 0 });
  });

  it('turns a refund email message into one job on the emails queue', async () => {
    const message = { type: 'order.refund_email', payload: { orderId: ORDER_ID } };
    await ctx.db.insert(outbox).values([message, message]);

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 2, failed: 0 });

    const job = await queues.emails.getJob(refundEmailJobId(ORDER_ID));
    expect(job).toMatchObject({ name: REFUND_EMAIL_JOB, data: { orderId: ORDER_ID } });
    expect(job!.opts.attempts).toBe(8);
    expect(await queues.emails.getJobCounts()).toMatchObject({ waiting: 1 });
  });

  it('backs off on bad messages and keeps going', async () => {
    const [bad, unknown, good] = await ctx.db
      .insert(outbox)
      .values([
        { type: 'order.expiry_scheduled', payload: { orderId: 'not-a-uuid' } },
        { type: 'order.unknown', payload: {} },
        { type: 'order.confirmation_email', payload: { orderId: ORDER_ID } },
      ])
      .returning();

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 1, failed: 2 });

    const rows = new Map((await ctx.db.select().from(outbox)).map((row) => [row.id, row]));
    for (const failed of [rows.get(bad!.id)!, rows.get(unknown!.id)!]) {
      expect(failed).toMatchObject({ attempts: 1, dispatchedAt: null });
      expect(failed.lastError).toBeTruthy();
      expect(failed.availableAt.getTime()).toBeGreaterThan(Date.now());
    }
    expect(rows.get(unknown!.id)!.availableAt.getTime()).toBeGreaterThan(Date.now() + 30 * 60_000);
    expect(rows.get(good!.id)!.dispatchedAt).not.toBeNull();
  });

  it('holds no database lock while waiting on Redis and gives up after a timeout', async () => {
    const [message] = await ctx.db
      .insert(outbox)
      .values({ type: 'order.confirmation_email', payload: { orderId: ORDER_ID } })
      .returning();
    let lockedByRelay: boolean | undefined;
    const hangingQueues = {
      orders: queues.orders,
      emails: {
        add: async () => {
          lockedByRelay = await ctx.db
            .execute(sql`select id from outbox where id = ${message!.id} for update nowait`)
            .then(() => false)
            .catch(() => true);
          return new Promise(() => {});
        },
      },
    } as unknown as Queues;

    expect(
      await relayOutboxBatch(ctx.db, hangingQueues, { refundDelayMs: 0, enqueueTimeoutMs: 100 }),
    ).toEqual({ dispatched: 0, failed: 1 });

    expect(lockedByRelay).toBe(false);
    const [row] = await ctx.db.select().from(outbox).where(eq(outbox.id, message!.id));
    expect(row).toMatchObject({ attempts: 1, dispatchedAt: null });
    expect(row!.lastError).toContain('timed out');
  });

  it('skips rows claimed by another relay until the lease expires', async () => {
    const [message] = await ctx.db
      .insert(outbox)
      .values({
        type: 'order.confirmation_email',
        payload: { orderId: ORDER_ID },
        availableAt: sql`now() + interval '30 seconds'`,
      })
      .returning();

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 0, failed: 0 });

    await ctx.db
      .update(outbox)
      .set({ availableAt: sql`now() - interval '1 second'` })
      .where(eq(outbox.id, message!.id));
    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 1, failed: 0 });
  });

  it('stops before the lease runs out and releases the rest of the batch', async () => {
    await ctx.db.insert(outbox).values(
      Array.from({ length: 5 }, () => ({
        type: 'order.confirmation_email',
        payload: { orderId: ORDER_ID },
      })),
    );
    const slowQueues = {
      orders: queues.orders,
      emails: { add: () => new Promise((resolve) => setTimeout(resolve, 300)) },
    } as unknown as Queues;

    const result = await relayOutboxBatch(ctx.db, slowQueues, {
      refundDelayMs: 0,
      leaseSeconds: 2,
      enqueueTimeoutMs: 400,
    });

    expect(result.failed).toBe(0);
    expect(result.dispatched).toBeGreaterThan(0);
    expect(result.dispatched).toBeLessThan(5);
    const released = await ctx.db
      .select()
      .from(outbox)
      .where(and(isNull(outbox.dispatchedAt), lte(outbox.availableAt, sql`now()`)));
    expect(released).toHaveLength(5 - result.dispatched);
    expect(released.every((row) => row.attempts === 0)).toBe(true);
  });
});
