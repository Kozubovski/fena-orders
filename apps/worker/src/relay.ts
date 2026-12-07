import { outbox, type Db, type OutboxMessage } from '@fena/db';
import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  CONFIRMATION_EMAIL_JOB,
  confirmationEmailJobId,
  EXPIRE_ORDER_JOB,
  expireOrderJobId,
  REFUND_EMAIL_JOB,
  refundEmailJobId,
  REFUND_ORDER_JOB,
  refundOrderJobId,
  type Queues,
} from './queue';

const BATCH_SIZE = 50;
const MAX_BACKOFF_SECONDS = 60;
const UNKNOWN_TYPE_BACKOFF_SECONDS = 3600;

const expiryScheduledSchema = z.object({ orderId: z.uuid(), expiresAt: z.iso.datetime() });
const orderIdSchema = z.object({ orderId: z.uuid() });

export type RelayOptions = { refundDelayMs: number };

type Handler = (queues: Queues, payload: unknown, options: RelayOptions) => Promise<void>;

const handlers: Record<string, Handler> = {
  'order.expiry_scheduled': async (queues, payload) => {
    const { orderId, expiresAt } = expiryScheduledSchema.parse(payload);
    await queues.orders.add(
      EXPIRE_ORDER_JOB,
      { orderId },
      {
        jobId: expireOrderJobId(orderId),
        delay: Math.max(0, Date.parse(expiresAt) - Date.now()),
      },
    );
  },
  'order.confirmation_email': async (queues, payload) => {
    const { orderId } = orderIdSchema.parse(payload);
    await queues.emails.add(
      CONFIRMATION_EMAIL_JOB,
      { orderId },
      { jobId: confirmationEmailJobId(orderId) },
    );
  },
  'order.refund_email': async (queues, payload) => {
    const { orderId } = orderIdSchema.parse(payload);
    await queues.emails.add(REFUND_EMAIL_JOB, { orderId }, { jobId: refundEmailJobId(orderId) });
  },
  'order.refund_requested': async (queues, payload, options) => {
    const { orderId } = orderIdSchema.parse(payload);
    await queues.orders.add(
      REFUND_ORDER_JOB,
      { orderId },
      { jobId: refundOrderJobId(orderId), delay: options.refundDelayMs },
    );
  },
};

export type RelayResult = { dispatched: number; failed: number };

export async function relayOutboxBatch(
  db: Db,
  queues: Queues,
  options: RelayOptions = { refundDelayMs: 3000 },
): Promise<RelayResult> {
  return db.transaction(async (tx) => {
    const messages = await tx
      .select()
      .from(outbox)
      .where(and(isNull(outbox.dispatchedAt), lte(outbox.availableAt, sql`now()`)))
      .orderBy(asc(outbox.createdAt))
      .limit(BATCH_SIZE)
      .for('update', { skipLocked: true });

    const result: RelayResult = { dispatched: 0, failed: 0 };
    for (const message of messages) {
      try {
        await dispatch(queues, message, options);
        await tx
          .update(outbox)
          .set({ dispatchedAt: sql`now()` })
          .where(eq(outbox.id, message.id));
        result.dispatched += 1;
      } catch (error) {
        const attempts = message.attempts + 1;
        const backoff =
          error instanceof UnknownTypeError
            ? UNKNOWN_TYPE_BACKOFF_SECONDS
            : Math.min(2 ** attempts, MAX_BACKOFF_SECONDS);
        await tx
          .update(outbox)
          .set({
            attempts,
            lastError: error instanceof Error ? error.message : String(error),
            availableAt: sql`now() + make_interval(secs => ${backoff})`,
          })
          .where(eq(outbox.id, message.id));
        result.failed += 1;
      }
    }
    return result;
  });
}

class UnknownTypeError extends Error {}

async function dispatch(queues: Queues, message: OutboxMessage, options: RelayOptions) {
  const handler = handlers[message.type];
  if (!handler) {
    throw new UnknownTypeError(`Unknown outbox message type: ${message.type}`);
  }
  await handler(queues, message.payload, options);
}

export function startRelayLoop(
  relay: () => Promise<RelayResult>,
  intervalMs: number,
  onResult: (result: RelayResult) => void,
  onError: (error: unknown) => void,
) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  const tick = async () => {
    try {
      onResult(await relay());
    } catch (error) {
      onError(error);
    }
    if (!stopped) {
      timer = setTimeout(() => (running = tick()), intervalMs);
    }
  };
  running = tick();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
