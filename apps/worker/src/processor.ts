import {
  completeRefund,
  completeStaleRefunds,
  expireOrder,
  expireOverdueOrders,
  type Db,
} from '@fena/db';
import type { Job, Queue } from 'bullmq';
import type { Logger } from 'pino';
import {
  markEmailFailed,
  sendOrderConfirmation,
  sendRefundConfirmation,
  type EmailKind,
  type EmailOptions,
  type MailTransport,
} from './email/send';
import { requeueStaleEmails } from './email/recover';
import {
  CONFIRMATION_EMAIL_JOB,
  EXPIRE_ORDER_JOB,
  EXPIRY_SWEEP_JOB,
  REFUND_EMAIL_JOB,
  REFUND_ORDER_JOB,
  type OrderJobData,
} from './queue';

// A refund still pending this long has lost its job (e.g. attempts exhausted); the sweeper finishes it.
export const STALE_REFUND_MS = 5 * 60_000;

export function createOrdersProcessor(db: Db, emails: Queue, logger: Logger) {
  return async (job: Job) => {
    switch (job.name) {
      case EXPIRE_ORDER_JOB: {
        const { orderId } = job.data as OrderJobData;
        const result = await expireOrder(db, orderId);
        logger.info({ jobId: job.id, orderId, result }, 'order expiry processed');
        return result;
      }
      case REFUND_ORDER_JOB: {
        const { orderId } = job.data as OrderJobData;
        const result = await completeRefund(db, orderId);
        logger.info({ jobId: job.id, orderId, result }, 'order refund processed');
        return result;
      }
      case EXPIRY_SWEEP_JOB: {
        const expired = await expireOverdueOrders(db);
        const refunded = await completeStaleRefunds(db, STALE_REFUND_MS);
        const emailsRequeued = await requeueStaleEmails(db, emails);
        logger.info({ jobId: job.id, expired, refunded, emailsRequeued }, 'expiry sweep finished');
        return { expired, refunded, emailsRequeued };
      }
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  };
}

const EMAIL_KINDS: Record<string, EmailKind> = {
  [CONFIRMATION_EMAIL_JOB]: 'confirmation',
  [REFUND_EMAIL_JOB]: 'refund',
};

export function createEmailsProcessor(
  db: Db,
  transport: MailTransport,
  options: EmailOptions,
  logger: Logger,
) {
  return async (job: Job) => {
    const kind = EMAIL_KINDS[job.name];
    if (!kind) {
      throw new Error(`Unknown job: ${job.name}`);
    }
    const { orderId } = job.data as OrderJobData;
    const send = kind === 'confirmation' ? sendOrderConfirmation : sendRefundConfirmation;
    const result = await send(db, transport, orderId, options);
    logger.info(
      { jobId: job.id, orderId, kind, attempt: job.attemptsMade + 1, result },
      `${kind} email processed`,
    );
    return result;
  };
}

export function createEmailFailureHandler(db: Db, logger: Logger) {
  return async (job: Job | undefined, error: Error) => {
    if (!job) {
      return;
    }
    const { orderId } = job.data as OrderJobData;
    const attempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < attempts) {
      logger.warn(
        { jobId: job.id, orderId, attempt: job.attemptsMade, attempts, err: error.message },
        'email attempt failed, will retry',
      );
      return;
    }
    await markEmailFailed(db, orderId, EMAIL_KINDS[job.name] ?? 'confirmation');
    logger.error(
      { jobId: job.id, orderId, attempts, err: error.message },
      'email failed permanently',
    );
  };
}
