import { orders, outbox } from '@fena/db';
import { Worker } from 'bullmq';
import { eq, sql } from 'drizzle-orm';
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
import type { MailTransport } from '../src/email/send';
import { createEmailFailureHandler, createEmailsProcessor } from '../src/processor';
import { createEmailsQueue, createOrdersQueue, EMAILS_QUEUE, type Queues } from '../src/queue';
import { relayOutboxBatch } from '../src/relay';
import { insertPendingOrder, readState, useTestDb } from './helpers';

const options = { from: 'orders@fena.local', failureRate: 0 };
const logger = pino({ level: 'silent' });

async function waitFor(check: () => Promise<boolean>, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe('payment to confirmation email', () => {
  const ctx = useTestDb();
  let connection: Redis;
  let queues: Queues;
  let worker: Worker | undefined;
  let workerConnection: Redis | undefined;

  beforeAll(() => {
    connection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    queues = { orders: createOrdersQueue(connection), emails: createEmailsQueue(connection) };
  });

  beforeEach(async () => {
    await queues.orders.obliterate({ force: true });
    await queues.emails.obliterate({ force: true });
  });

  afterEach(async () => {
    await worker?.close();
    await workerConnection?.quit();
    worker = undefined;
    workerConnection = undefined;
  });

  afterAll(async () => {
    await queues.orders.close();
    await queues.emails.close();
    await connection.quit();
  });

  // Same writes as the API payment: the paid order and its outbox message commit together.
  const payOrder = async () => {
    const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: 600 });
    await ctx.db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          paymentStatus: 'paid',
          status: 'confirmed',
          emailStatus: 'pending',
          paidAt: sql`now()`,
        })
        .where(eq(orders.id, orderId));
      await tx.insert(outbox).values({ type: 'order.confirmation_email', payload: { orderId } });
    });
    return orderId;
  };

  const startWorker = (transport: MailTransport) => {
    workerConnection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    worker = new Worker(EMAILS_QUEUE, createEmailsProcessor(ctx.db, transport, options, logger), {
      connection: workerConnection,
    });
    const onFailed = createEmailFailureHandler(ctx.db, logger);
    worker.on('failed', (job, error) => void onFailed(job, error));
  };

  const emailSent = (orderId: string) => async () =>
    (await readState(ctx.db, orderId)).order.emailStatus === 'sent';

  it('relays the outbox message and sends the email once', async () => {
    const orderId = await payOrder();
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'ok' });

    expect(await relayOutboxBatch(ctx.db, queues)).toEqual({ dispatched: 1, failed: 0 });
    startWorker({ sendMail } as unknown as MailTransport);
    await waitFor(emailSent(orderId));

    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: 'oliver.bennett@example.co.uk' });
    expect((await readState(ctx.db, orderId)).order.paymentStatus).toBe('paid');
  });

  it('keeps the order paid while SMTP fails and sends on the retry', async () => {
    const orderId = await payOrder();
    const sendMail = vi
      .fn()
      .mockRejectedValueOnce(new Error('smtp unavailable'))
      .mockResolvedValue({ messageId: 'ok' });

    await relayOutboxBatch(ctx.db, queues);
    startWorker({ sendMail } as unknown as MailTransport);

    await waitFor(async () => sendMail.mock.calls.length === 1);
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      paymentStatus: 'paid',
      emailStatus: 'pending',
    });

    await waitFor(emailSent(orderId));
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail.mock.calls[1]![0].messageId).toBe(sendMail.mock.calls[0]![0].messageId);
  });
});
