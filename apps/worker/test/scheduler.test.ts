import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { createOrdersProcessor } from '../src/processor';
import {
  createEmailsQueue,
  createOrdersQueue,
  EXPIRY_SWEEP_JOB,
  ORDERS_QUEUE,
  type Queues,
} from '../src/queue';
import { relayOutboxBatch, startRelayLoop } from '../src/relay';
import { createSweepSchedulerCheck } from '../src/scheduler';
import { insertPendingOrder, readState, useTestDb } from './helpers';

describe('sweeper scheduler recovery', () => {
  const ctx = useTestDb();
  let connection: Redis;
  let queues: Queues;
  let worker: Worker | undefined;
  let stopRelay: (() => Promise<void>) | undefined;

  beforeAll(() => {
    connection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    queues = { orders: createOrdersQueue(connection), emails: createEmailsQueue(connection) };
  });

  beforeEach(async () => {
    await connection.flushdb();
  });

  afterEach(async () => {
    await stopRelay?.();
    await worker?.close();
    stopRelay = undefined;
    worker = undefined;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await queues.orders.close();
    await queues.emails.close();
    await connection.quit();
  });

  it('restores a lost scheduler and expires orders using the same worker and connection', async () => {
    const checkScheduler = createSweepSchedulerCheck(queues.orders, 100);
    await checkScheduler();
    const errors: Error[] = [];
    stopRelay = startRelayLoop(
      async () => {
        await checkScheduler();
        return relayOutboxBatch(ctx.db, queues);
      },
      20,
      () => {},
      (error) => errors.push(error as Error),
    );
    worker = new Worker(
      ORDERS_QUEUE,
      createOrdersProcessor(ctx.db, queues.emails, pino({ level: 'silent' })),
      { connection },
    );
    worker.on('error', (error) => errors.push(error));
    await worker.waitUntilReady();
    await vi.waitFor(async () => {
      expect(await queues.orders.getCompletedCount()).toBeGreaterThan(0);
    });

    // Let active work finish so only persisted queue state is lost, not an in-flight job lock.
    await worker.pause();
    const clientId = await connection.call('CLIENT', 'ID');
    await connection.flushdb();
    const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: -1 });
    await worker.resume();

    await vi.waitFor(
      async () => {
        expect((await readState(ctx.db, orderId)).order.paymentStatus).toBe('expired');
      },
      { timeout: 5000 },
    );
    expect(connection.status).toBe('ready');
    expect(await connection.call('CLIENT', 'ID')).toBe(clientId);
    expect(await queues.orders.getJobSchedulersCount()).toBe(1);
    expect(errors).toEqual([]);
  });

  it('keeps one scheduler across instances without rescheduling an existing job', async () => {
    const first = createSweepSchedulerCheck(queues.orders, 100);
    const second = createSweepSchedulerCheck(queues.orders, 100);
    await Promise.all([first(), second()]);
    expect(await queues.orders.getJobSchedulersCount()).toBe(1);
    const before = await queues.orders.getJobScheduler(EXPIRY_SWEEP_JOB);
    const upsert = vi.spyOn(queues.orders, 'upsertJobScheduler');

    await new Promise((resolve) => setTimeout(resolve, 120));
    await Promise.all([first(), second()]);

    expect(upsert).not.toHaveBeenCalled();
    expect(await queues.orders.getJobScheduler(EXPIRY_SWEEP_JOB)).toEqual(before);
  });

  it('retries a failed check on the next loop instead of waiting a full sweep interval', async () => {
    const checkScheduler = createSweepSchedulerCheck(queues.orders, 60_000);
    vi.spyOn(queues.orders, 'getJobScheduler').mockRejectedValueOnce(
      new Error('Redis unavailable'),
    );

    await expect(checkScheduler()).rejects.toThrow('Redis unavailable');
    await checkScheduler();

    expect(await queues.orders.getJobSchedulersCount()).toBe(1);
  });
});
