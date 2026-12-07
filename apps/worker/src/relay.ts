import { outbox, type Db, type OutboxMessage } from '@fena/db';
import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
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
const LEASE_SECONDS = 30;

const expiryScheduledSchema = z.object({ orderId: z.uuid(), expiresAt: z.iso.datetime() });
const orderIdSchema = z.object({ orderId: z.uuid() });

export type RelayOptions = {
  refundDelayMs: number;
  enqueueTimeoutMs?: number;
  leaseSeconds?: number;
};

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

// Claims rows with a short lease instead of holding a transaction while Redis is called:
// a slow or failed enqueue never blocks the database, and a crashed relay's rows reappear
// once the lease expires. Job ids make a repeated enqueue harmless.
export async function relayOutboxBatch(
  db: Db,
  queues: Queues,
  options: RelayOptions = { refundDelayMs: 3000 },
): Promise<RelayResult> {
  const due = db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(isNull(outbox.dispatchedAt), lte(outbox.availableAt, sql`now()`)))
    .orderBy(asc(outbox.createdAt))
    .limit(BATCH_SIZE)
    .for('update', { skipLocked: true });
  const leaseSeconds = options.leaseSeconds ?? LEASE_SECONDS;
  const enqueueTimeoutMs = options.enqueueTimeoutMs ?? 5000;
  // Stop early so the batch normally ends before the lease does. A takeover is still possible
  // (the timeout does not cancel the Redis call, the DB write may lag); job ids absorb it.
  const stopAt = Date.now() + leaseSeconds * 1000 - enqueueTimeoutMs - 1000;
  const messages = await db
    .update(outbox)
    .set({ availableAt: sql`now() + make_interval(secs => ${leaseSeconds})` })
    .where(inArray(outbox.id, due))
    .returning();
  messages.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const result: RelayResult = { dispatched: 0, failed: 0 };
  for (const [index, message] of messages.entries()) {
    if (Date.now() >= stopAt) {
      const rest = messages.slice(index).map((row) => row.id);
      await db
        .update(outbox)
        .set({ availableAt: sql`now()` })
        .where(inArray(outbox.id, rest));
      break;
    }
    try {
      await withTimeout(dispatch(queues, message, options), enqueueTimeoutMs);
      await db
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
      await db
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
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Enqueue timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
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
