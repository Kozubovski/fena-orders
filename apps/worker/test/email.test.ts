import { orders } from '@fena/db';
import type { Job } from 'bullmq';
import { eq, sql } from 'drizzle-orm';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { renderOrderConfirmation, renderRefundConfirmation } from '../src/email/render';
import {
  sendOrderConfirmation,
  sendRefundConfirmation,
  type MailTransport,
} from '../src/email/send';
import { createEmailFailureHandler } from '../src/processor';
import { COUPON_CODE, insertPendingOrder, readState, useTestDb } from './helpers';

const options = { from: 'orders@fena.local', failureRate: 0 };
const logger = pino({ level: 'silent' });

function fakeTransport() {
  const sendMail = vi.fn().mockResolvedValue({ messageId: 'test' });
  return { sendMail, transport: { sendMail } as unknown as MailTransport };
}

describe('renderOrderConfirmation', () => {
  const email = renderOrderConfirmation({
    id: 'order-123',
    customerName: 'Aoife <Murphy>',
    currency: 'EUR',
    vatRateBps: 2300,
    couponCode: 'WELCOME10',
    subtotalMinor: 209800,
    discountMinor: 20980,
    vatMinor: 43428,
    totalMinor: 232248,
    items: [{ productName: 'Oak Desk', quantity: 2, unitPriceMinor: 104900, totalMinor: 232248 }],
  });

  it('includes items, discount, VAT rate and total in the order currency', () => {
    expect(email.subject).toContain('order-123');
    for (const body of [email.text, email.html]) {
      expect(body).toContain('Oak Desk');
      expect(body).toContain('€1,049.00');
      expect(body).toContain('€2,098.00');
      expect(body).toContain('Discount (WELCOME10)');
      expect(body).toContain('-€209.80');
      expect(body).toContain('VAT (23%)');
      expect(body).toContain('€434.28');
      expect(body).toContain('€2,322.48');
    }
  });

  it('escapes HTML in user data', () => {
    expect(email.html).toContain('Aoife &lt;Murphy&gt;');
    expect(email.text).toContain('Aoife <Murphy>');
  });
});

describe('renderRefundConfirmation', () => {
  const email = renderRefundConfirmation({
    id: '3b2f7c1e-8a4d-4f6b-9c1a-2d5e7f9a0b1c',
    customerName: 'Oliver',
    currency: 'GBP',
    vatRateBps: 2000,
    couponCode: null,
    subtotalMinor: 2000,
    discountMinor: 0,
    vatMinor: 400,
    totalMinor: 2400,
    items: [{ productName: 'Cable', quantity: 2, unitPriceMinor: 1000, totalMinor: 2400 }],
    refundedAt: new Date('2026-12-06T12:00:00Z'),
  });

  it('includes the short order id, refunded amount, items and date', () => {
    expect(email.subject).toBe('Your refund for order #3b2f7c1e');
    for (const body of [email.text, email.html]) {
      expect(body).toContain('£24.00');
      expect(body).toContain('Cable');
      expect(body).toContain('6 December 2026');
    }
  });
});

describe('sendOrderConfirmation', () => {
  const ctx = useTestDb();

  const insertPaidOrder = async () => {
    const orderId = await insertPendingOrder(ctx.db, {
      expiresInSeconds: 600,
      couponCode: COUPON_CODE,
    });
    await ctx.db
      .update(orders)
      .set({
        paymentStatus: 'paid',
        status: 'confirmed',
        emailStatus: 'pending',
        paidAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
    return orderId;
  };

  it('sends the email and marks it sent without touching the payment', async () => {
    const orderId = await insertPaidOrder();
    const { sendMail, transport } = fakeTransport();

    expect(await sendOrderConfirmation(ctx.db, transport, orderId, options)).toBe('sent');

    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0]![0]).toMatchObject({
      from: 'orders@fena.local',
      to: 'oliver.bennett@example.co.uk',
      subject: `Order confirmation ${orderId}`,
      messageId: `<confirmation-${orderId}@fena.local>`,
    });
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      emailStatus: 'sent',
      paymentStatus: 'paid',
      status: 'confirmed',
    });
  });

  it('keeps the email pending on a transport failure and succeeds on retry', async () => {
    const orderId = await insertPaidOrder();
    const { sendMail, transport } = fakeTransport();
    sendMail.mockRejectedValueOnce(new Error('connection refused'));

    await expect(sendOrderConfirmation(ctx.db, transport, orderId, options)).rejects.toThrow(
      'connection refused',
    );
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      emailStatus: 'pending',
      paymentStatus: 'paid',
    });

    expect(await sendOrderConfirmation(ctx.db, transport, orderId, options)).toBe('sent');
    expect((await readState(ctx.db, orderId)).order.emailStatus).toBe('sent');
  });

  it('does not send twice', async () => {
    const orderId = await insertPaidOrder();
    const { sendMail, transport } = fakeTransport();

    await sendOrderConfirmation(ctx.db, transport, orderId, options);
    expect(await sendOrderConfirmation(ctx.db, transport, orderId, options)).toBe('already_sent');

    expect(sendMail).toHaveBeenCalledOnce();
  });

  it('resends with the same Message-ID when the sent status was not saved', async () => {
    const orderId = await insertPaidOrder();
    const { sendMail, transport } = fakeTransport();

    await sendOrderConfirmation(ctx.db, transport, orderId, options);
    await ctx.db.update(orders).set({ emailStatus: 'pending' }).where(eq(orders.id, orderId));
    expect(await sendOrderConfirmation(ctx.db, transport, orderId, options)).toBe('sent');

    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail.mock.calls[1]![0].messageId).toBe(sendMail.mock.calls[0]![0].messageId);
  });

  it('fails without sending when the simulated failure rate hits', async () => {
    const orderId = await insertPaidOrder();
    const { sendMail, transport } = fakeTransport();

    await expect(
      sendOrderConfirmation(ctx.db, transport, orderId, { ...options, failureRate: 1 }),
    ).rejects.toThrow('Simulated');
    expect(sendMail).not.toHaveBeenCalled();
  });

  describe('failure handler', () => {
    const job = (orderId: string, attemptsMade: number) =>
      ({ id: `email-${orderId}`, data: { orderId }, attemptsMade, opts: { attempts: 8 } }) as Job;

    it('marks the email failed after the last attempt', async () => {
      const orderId = await insertPaidOrder();
      const handler = createEmailFailureHandler(ctx.db, logger);

      await handler(job(orderId, 7), new Error('smtp down'));
      expect((await readState(ctx.db, orderId)).order.emailStatus).toBe('pending');

      await handler(job(orderId, 8), new Error('smtp down'));
      expect((await readState(ctx.db, orderId)).order).toMatchObject({
        emailStatus: 'failed',
        paymentStatus: 'paid',
        status: 'confirmed',
      });
    });
  });
});

describe('sendRefundConfirmation', () => {
  const ctx = useTestDb();

  const insertRefundedOrder = async () => {
    const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: 600 });
    await ctx.db
      .update(orders)
      .set({
        paymentStatus: 'refunded',
        status: 'refunded',
        emailStatus: 'sent',
        refundEmailStatus: 'pending',
        paidAt: sql`now()`,
        refundedAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
    return orderId;
  };

  it('sends once and marks only the refund email sent', async () => {
    const orderId = await insertRefundedOrder();
    const { sendMail, transport } = fakeTransport();

    expect(await sendRefundConfirmation(ctx.db, transport, orderId, options)).toBe('sent');
    expect(await sendRefundConfirmation(ctx.db, transport, orderId, options)).toBe('already_sent');

    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0]![0]).toMatchObject({
      to: 'oliver.bennett@example.co.uk',
      subject: `Your refund for order #${orderId.slice(0, 8)}`,
      messageId: `<refund-${orderId}@fena.local>`,
    });
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      refundEmailStatus: 'sent',
      emailStatus: 'sent',
      paymentStatus: 'refunded',
      status: 'refunded',
    });
  });

  it('marks the refund email failed after the last attempt', async () => {
    const orderId = await insertRefundedOrder();
    const handler = createEmailFailureHandler(ctx.db, logger);
    const job = {
      id: `refund-email-${orderId}`,
      name: 'order.refund-email',
      data: { orderId },
      attemptsMade: 8,
      opts: { attempts: 8 },
    } as Job;

    await handler(job, new Error('smtp down'));
    expect((await readState(ctx.db, orderId)).order).toMatchObject({
      refundEmailStatus: 'failed',
      emailStatus: 'sent',
    });
  });
});
