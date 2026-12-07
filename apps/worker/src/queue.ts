import { Queue, type ConnectionOptions } from 'bullmq';

export const ORDERS_QUEUE = 'orders';
export const EXPIRE_ORDER_JOB = 'order.expire';
export const EXPIRY_SWEEP_JOB = 'orders.expiry-sweep';
export const REFUND_ORDER_JOB = 'order.refund';

export const EMAILS_QUEUE = 'emails';
export const CONFIRMATION_EMAIL_JOB = 'order.confirmation-email';
export const REFUND_EMAIL_JOB = 'order.refund-email';
export const EMAIL_JOB_ATTEMPTS = 8;

export type OrderJobData = { orderId: string };

export type Queues = { orders: Queue; emails: Queue };

export function expireOrderJobId(orderId: string) {
  return `expire-${orderId}`;
}

export function refundOrderJobId(orderId: string) {
  return `refund-${orderId}`;
}

export function confirmationEmailJobId(orderId: string) {
  return `email-${orderId}`;
}

export function refundEmailJobId(orderId: string) {
  return `refund-email-${orderId}`;
}

export function createOrdersQueue(connection: ConnectionOptions) {
  return new Queue(ORDERS_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: false,
    },
  });
}

export function createEmailsQueue(connection: ConnectionOptions) {
  return new Queue(EMAILS_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: EMAIL_JOB_ATTEMPTS,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: false,
    },
  });
}
