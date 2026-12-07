import { customers, discountCoupons, expireOrder, orders, outbox } from '@fena/db';
import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { stockOf, useTestApp } from './helpers';

const OLIVER = 'oliver.bennett@example.co.uk';

describe('POST /orders/:id/payments', () => {
  const ctx = useTestApp();

  const createOrder = async (couponCode?: string) => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/orders',
      payload: { email: OLIVER, items: [{ productId: 'prod_006', quantity: 2 }], couponCode },
    });
    return response.json<{ id: string }>().id;
  };

  const pay = (orderId: string, outcome: 'success' | 'failure') =>
    ctx.app.inject({ method: 'POST', url: `/orders/${orderId}/payments`, payload: { outcome } });

  const setExpiresAt = (orderId: string, expiresAt: ReturnType<typeof sql>) =>
    ctx.app.db.update(orders).set({ expiresAt }).where(eq(orders.id, orderId));

  const customerCounts = async () => {
    const [customer] = await ctx.app.db
      .select()
      .from(customers)
      .where(eq(customers.id, 'cust_001'));
    return {
      completed: customer!.completedOrdersCount,
      abandoned: customer!.abandonedOrdersCount,
    };
  };

  const couponRedeemed = async () => {
    const [coupon] = await ctx.app.db
      .select()
      .from(discountCoupons)
      .where(
        and(eq(discountCoupons.customerId, 'cust_001'), eq(discountCoupons.code, 'WELCOME10')),
      );
    return coupon!.redeemedAt !== null;
  };

  it('confirms the order on success', async () => {
    const orderId = await createOrder();

    const response = await pay(orderId, 'success');

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.attempt).toEqual({ outcome: 'success', failureReason: null });
    expect(body.order).toMatchObject({
      id: orderId,
      status: 'confirmed',
      paymentStatus: 'paid',
      emailStatus: 'pending',
      paymentAttempts: [{ outcome: 'succeeded', failureReason: null }],
    });
    expect(body.order.paidAt).not.toBeNull();
    expect(await customerCounts()).toEqual({ completed: 5, abandoned: 1 });
    expect(await stockOf(ctx.app, 'prod_006')).toBe(58);

    const emails = await ctx.app.db
      .select()
      .from(outbox)
      .where(eq(outbox.type, 'order.confirmation_email'));
    expect(emails).toMatchObject([{ payload: { orderId }, dispatchedAt: null }]);

    const detail = await ctx.app.inject({ method: 'GET', url: `/orders/${orderId}` });
    expect(detail.json()).toEqual(body.order);
  });

  it('keeps the order pending after a failure and accepts a retry', async () => {
    const orderId = await createOrder();

    const failed = await pay(orderId, 'failure');
    expect(failed.statusCode).toBe(200);
    expect(failed.json()).toMatchObject({
      attempt: { outcome: 'failure', failureReason: 'card_declined' },
      order: { status: 'pending', paymentStatus: 'pending', paidAt: null },
    });

    const succeeded = await pay(orderId, 'success');
    expect(succeeded.statusCode).toBe(200);
    expect(succeeded.json().order).toMatchObject({
      paymentStatus: 'paid',
      paymentAttempts: [
        { outcome: 'failed', failureReason: 'card_declined' },
        { outcome: 'succeeded', failureReason: null },
      ],
    });
  });

  it('rejects a payment after expiry and expires the order', async () => {
    const orderId = await createOrder('WELCOME10');
    await setExpiresAt(orderId, sql`now() - interval '1 second'`);

    const response = await pay(orderId, 'success');

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('order_expired');
    const [order] = await ctx.app.db.select().from(orders).where(eq(orders.id, orderId));
    expect(order).toMatchObject({ paymentStatus: 'expired', status: 'cancelled' });
    expect(await stockOf(ctx.app, 'prod_006')).toBe(60);
    expect(await couponRedeemed()).toBe(false);
    expect(await customerCounts()).toEqual({ completed: 4, abandoned: 2 });

    const failure = await pay(orderId, 'failure');
    expect(failure.statusCode).toBe(409);
    expect(failure.json().error.code).toBe('order_expired');
  });

  it('rejects a second successful payment', async () => {
    const orderId = await createOrder();

    await pay(orderId, 'success');
    const second = await pay(orderId, 'success');

    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('payment_not_allowed');
    expect(await customerCounts()).toEqual({ completed: 5, abandoned: 1 });
  });

  it('returns 404 for an unknown order', async () => {
    const response = await pay('00000000-0000-4000-8000-000000000000', 'success');

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('order_not_found');
  });

  it('returns 400 for an invalid outcome', async () => {
    const orderId = await createOrder();

    const response = await ctx.app.inject({
      method: 'POST',
      url: `/orders/${orderId}/payments`,
      payload: { outcome: 'maybe' },
    });

    expect(response.statusCode).toBe(400);
  });

  it.each([1, 2, 3, 4, 5])(
    'lets exactly one of payment and expiry win at the deadline (run %i)',
    async () => {
      const orderId = await createOrder('WELCOME10');
      await setExpiresAt(orderId, sql`now() + interval '5 milliseconds'`);

      const [payment] = await Promise.all([
        pay(orderId, 'success'),
        expireOrder(ctx.app.db, orderId),
        expireOrder(ctx.app.db, orderId),
      ]);
      await expireOrder(ctx.app.db, orderId);

      const [order] = await ctx.app.db.select().from(orders).where(eq(orders.id, orderId));
      if (payment.statusCode === 200) {
        expect(order).toMatchObject({ paymentStatus: 'paid', status: 'confirmed' });
        expect(await stockOf(ctx.app, 'prod_006')).toBe(58);
        expect(await couponRedeemed()).toBe(true);
        expect(await customerCounts()).toEqual({ completed: 5, abandoned: 1 });
      } else {
        expect(payment.json().error.code).toBe('order_expired');
        expect(order).toMatchObject({ paymentStatus: 'expired', status: 'cancelled' });
        expect(await stockOf(ctx.app, 'prod_006')).toBe(60);
        expect(await couponRedeemed()).toBe(false);
        expect(await customerCounts()).toEqual({ completed: 4, abandoned: 2 });
      }
    },
  );
});
