import { orders, outbox } from '@fena/db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers';

describe('POST /orders/:id/refund', () => {
  const ctx = useTestApp();

  const createOrder = async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/orders',
      payload: {
        email: 'oliver.bennett@example.co.uk',
        items: [{ productId: 'prod_006', quantity: 1 }],
      },
    });
    return response.json<{ id: string }>().id;
  };

  const pay = (orderId: string) =>
    ctx.app.inject({
      method: 'POST',
      url: `/orders/${orderId}/payments`,
      payload: { outcome: 'success' },
    });

  const refund = (orderId: string) =>
    ctx.app.inject({ method: 'POST', url: `/orders/${orderId}/refund` });

  const refundMessages = () =>
    ctx.app.db.select().from(outbox).where(eq(outbox.type, 'order.refund_requested'));

  it('accepts a refund for a paid order', async () => {
    const orderId = await createOrder();
    await pay(orderId);

    const response = await refund(orderId);

    expect(response.statusCode).toBe(202);
    expect(response.json().order).toMatchObject({
      id: orderId,
      status: 'confirmed',
      paymentStatus: 'refund_pending',
      refundedAt: null,
    });
    expect(await refundMessages()).toMatchObject([{ payload: { orderId }, dispatchedAt: null }]);
  });

  it('rejects a second refund request', async () => {
    const orderId = await createOrder();
    await pay(orderId);

    await refund(orderId);
    const second = await refund(orderId);

    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('refund_not_allowed');
    expect(await refundMessages()).toHaveLength(1);
  });

  it('accepts only one of two concurrent refund requests', async () => {
    const orderId = await createOrder();
    await pay(orderId);

    const responses = await Promise.all([refund(orderId), refund(orderId)]);

    expect(responses.map((r) => r.statusCode).sort()).toEqual([202, 409]);
    expect(await refundMessages()).toHaveLength(1);
  });

  it.each(['pending', 'expired', 'refunded'] as const)(
    'rejects a refund for a %s order',
    async (paymentStatus) => {
      const orderId = await createOrder();
      await ctx.app.db.update(orders).set({ paymentStatus }).where(eq(orders.id, orderId));

      const response = await refund(orderId);

      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe('refund_not_allowed');
      expect(await refundMessages()).toHaveLength(0);
    },
  );

  it('rejects a refund for an order that expired before payment', async () => {
    const orderId = await createOrder();
    await ctx.app.db
      .update(orders)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(orders.id, orderId));
    await pay(orderId);

    expect((await refund(orderId)).statusCode).toBe(409);
  });

  it('returns 404 for an unknown order', async () => {
    const response = await refund('00000000-0000-4000-8000-000000000000');

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('order_not_found');
  });
});
