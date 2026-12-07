import { customers, emailStatusEnum, orderItems, orders, type Db } from '@fena/db';
import { and, asc, eq, ne } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import { renderOrderConfirmation, renderRefundConfirmation } from './render';

export type MailTransport = Pick<Transporter, 'sendMail'>;

export type EmailOptions = { from: string; failureRate: number };

export type SendResult = 'sent' | 'already_sent';

export type EmailKind = 'confirmation' | 'refund';

type EmailStatus = (typeof emailStatusEnum.enumValues)[number];

export class SimulatedEmailFailure extends Error {
  constructor() {
    super('Simulated temporary SMTP failure');
  }
}

function statusColumn(kind: EmailKind) {
  return kind === 'confirmation' ? orders.emailStatus : orders.refundEmailStatus;
}

function statusValue(kind: EmailKind, status: EmailStatus) {
  return kind === 'confirmation' ? { emailStatus: status } : { refundEmailStatus: status };
}

async function sendOrderEmail(
  db: Db,
  transport: MailTransport,
  orderId: string,
  options: EmailOptions,
  kind: EmailKind,
): Promise<SendResult> {
  const [row] = await db
    .select({ order: orders, customerName: customers.name })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(eq(orders.id, orderId));
  if (!row) {
    throw new Error(`Order ${orderId} not found`);
  }
  const { order } = row;
  const currentStatus = kind === 'confirmation' ? order.emailStatus : order.refundEmailStatus;
  if (currentStatus === 'sent') {
    return 'already_sent';
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.productId));

  const data = {
    id: order.id,
    customerName: row.customerName,
    currency: order.currency,
    vatRateBps: order.vatRateBps,
    couponCode: order.couponCode,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    vatMinor: order.vatMinor,
    totalMinor: order.totalMinor,
    items: items.map((item) => ({
      productName: item.productName,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      totalMinor: item.lineTotalMinor,
    })),
  };
  const email =
    kind === 'confirmation'
      ? renderOrderConfirmation(data)
      : renderRefundConfirmation({ ...data, refundedAt: order.refundedAt ?? new Date() });

  if (Math.random() < options.failureRate) {
    throw new SimulatedEmailFailure();
  }

  await transport.sendMail({ from: options.from, to: order.email, ...email });

  await db
    .update(orders)
    .set(statusValue(kind, 'sent'))
    .where(and(eq(orders.id, orderId), ne(statusColumn(kind), 'sent')));
  return 'sent';
}

export function sendOrderConfirmation(
  db: Db,
  transport: MailTransport,
  orderId: string,
  options: EmailOptions,
) {
  return sendOrderEmail(db, transport, orderId, options, 'confirmation');
}

export function sendRefundConfirmation(
  db: Db,
  transport: MailTransport,
  orderId: string,
  options: EmailOptions,
) {
  return sendOrderEmail(db, transport, orderId, options, 'refund');
}

export async function markEmailFailed(db: Db, orderId: string, kind: EmailKind = 'confirmation') {
  await db
    .update(orders)
    .set(statusValue(kind, 'failed'))
    .where(and(eq(orders.id, orderId), eq(statusColumn(kind), 'pending')));
}
