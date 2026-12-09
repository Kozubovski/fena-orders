import type { Queue } from 'bullmq';
import { EXPIRY_SWEEP_JOB } from './queue';

export function createSweepSchedulerCheck(orders: Queue, intervalMs: number) {
  let nextCheckAt = 0;

  return async () => {
    if (Date.now() < nextCheckAt) {
      return;
    }

    const scheduler = await orders.getJobScheduler(EXPIRY_SWEEP_JOB);
    if (!scheduler || Number(scheduler.every) !== intervalMs) {
      await orders.upsertJobScheduler(
        EXPIRY_SWEEP_JOB,
        { every: intervalMs },
        { name: EXPIRY_SWEEP_JOB },
      );
    }
    nextCheckAt = Date.now() + intervalMs;
  };
}
