import { orders, type Db } from '@fena/db';
import type { Queue } from 'bullmq';
import { and, eq, lte, sql } from 'drizzle-orm';
import {
  CONFIRMATION_EMAIL_JOB,
  confirmationEmailJobId,
  REFUND_EMAIL_JOB,
  refundEmailJobId,
} from '../queue';

// Longer than all retries of one email job (8 attempts with exponential backoff take ~11 min).
export const STALE_EMAIL_MS = 15 * 60_000;

const KINDS = [
  {
    name: CONFIRMATION_EMAIL_JOB,
    jobId: confirmationEmailJobId,
    status: orders.emailStatus,
    since: orders.paidAt,
  },
  {
    name: REFUND_EMAIL_JOB,
    jobId: refundEmailJobId,
    status: orders.refundEmailStatus,
    since: orders.refundedAt,
  },
];

// Re-enqueues emails still pending long after payment or refund whose job is gone
// (e.g. Redis lost data) or finished without the status being saved.
export async function requeueStaleEmails(
  db: Db,
  emails: Queue,
  staleAfterMs = STALE_EMAIL_MS,
  limit = 100,
): Promise<number> {
  let requeued = 0;
  for (const kind of KINDS) {
    const stale = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(kind.status, 'pending'),
          lte(kind.since, sql`now() - make_interval(secs => ${staleAfterMs / 1000})`),
        ),
      )
      .limit(limit);

    for (const { id } of stale) {
      const jobId = kind.jobId(id);
      const job = await emails.getJob(jobId);
      if (job) {
        const state = await job.getState();
        if (state !== 'completed' && state !== 'failed') {
          continue;
        }
        await job.remove();
      }
      await emails.add(kind.name, { orderId: id }, { jobId });
      requeued += 1;
    }
  }
  return requeued;
}
