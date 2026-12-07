import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createTransport } from 'nodemailer';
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
// The full checkout path spans both apps, so this test drives the real API next to the worker.
import { buildApp } from '../../api/src/app';
import { loadConfig } from '../../api/src/config';
import { createEmailFailureHandler, createEmailsProcessor } from '../src/processor';
import { createEmailsQueue, createOrdersQueue, EMAILS_QUEUE, type Queues } from '../src/queue';
import { relayOutboxBatch } from '../src/relay';
import { readState, useTestDb } from './helpers';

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

// Real nodemailer pipeline that renders the message instead of opening an SMTP connection.
function capturingTransport() {
  const transport = createTransport({ jsonTransport: true });
  const sent: { messageId: string; to: string; subject: string }[] = [];
  const sendMail = vi.fn(async (mail: Parameters<typeof transport.sendMail>[0]) => {
    const info = await transport.sendMail(mail);
    const message = JSON.parse(info.message as unknown as string);
    sent.push({ messageId: info.messageId, to: message.to[0].address, subject: message.subject });
    return info;
  });
  return { sendMail, sent };
}

describe('checkout: API → outbox → queue → worker → email', () => {
  const ctx = useTestDb();
  let api: Awaited<ReturnType<typeof buildApp>>;
  let connection: Redis;
  let queues: Queues;
  let worker: Worker | undefined;
  let workerConnection: Redis | undefined;

  beforeAll(async () => {
    api = await buildApp(loadConfig({ LOG_LEVEL: 'silent', DATABASE_URL: inject('databaseUrl') }));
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
    await api.close();
    await queues.orders.close();
    await queues.emails.close();
    await connection.quit();
  });

  const checkout = async () => {
    const created = await api.inject({
      method: 'POST',
      url: '/orders',
      payload: {
        email: 'oliver.bennett@example.co.uk',
        items: [{ productId: 'prod_010', quantity: 1 }],
      },
    });
    expect(created.statusCode).toBe(201);
    const orderId: string = created.json().id;
    const paid = await api.inject({
      method: 'POST',
      url: `/orders/${orderId}/payments`,
      payload: { outcome: 'success' },
    });
    expect(paid.json().order).toMatchObject({ paymentStatus: 'paid', emailStatus: 'pending' });
    return orderId;
  };

  const startWorker = (sendMail: ReturnType<typeof capturingTransport>['sendMail']) => {
    workerConnection = new Redis(inject('redisUrl'), { maxRetriesPerRequest: null });
    worker = new Worker(
      EMAILS_QUEUE,
      createEmailsProcessor(ctx.db, { sendMail } as never, options, logger),
      { connection: workerConnection },
    );
    const onFailed = createEmailFailureHandler(ctx.db, logger);
    worker.on('failed', (job, error) => void onFailed(job, error));
  };

  const emailSent = (orderId: string) => async () =>
    (await readState(ctx.db, orderId)).order.emailStatus === 'sent';

  it('sends one confirmation email after a successful payment', async () => {
    const orderId = await checkout();
    const { sendMail, sent } = capturingTransport();

    expect(await relayOutboxBatch(ctx.db, queues)).toMatchObject({ dispatched: 2, failed: 0 });
    startWorker(sendMail);
    await waitFor(emailSent(orderId));

    expect(sent).toEqual([
      {
        messageId: `<confirmation-${orderId}@fena.local>`,
        to: 'oliver.bennett@example.co.uk',
        subject: `Order confirmation ${orderId}`,
      },
    ]);
    const order = await api.inject({ method: 'GET', url: `/orders/${orderId}` });
    expect(order.json()).toMatchObject({ paymentStatus: 'paid', emailStatus: 'sent' });
  });

  it('keeps the order paid while SMTP fails and sends on the retry', async () => {
    const orderId = await checkout();
    const { sendMail, sent } = capturingTransport();
    sendMail.mockImplementationOnce(async () => {
      throw new Error('smtp unavailable');
    });

    await relayOutboxBatch(ctx.db, queues);
    startWorker(sendMail);

    await waitFor(async () => sendMail.mock.calls.length === 1);
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      paymentStatus: 'paid',
      emailStatus: 'pending',
    });

    await waitFor(emailSent(orderId));
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sent.map((mail) => mail.messageId)).toEqual([`<confirmation-${orderId}@fena.local>`]);
  });
});
