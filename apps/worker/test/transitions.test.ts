import {
  completeRefund,
  completeStaleRefunds,
  expireOrder,
  expireOverdueOrders,
  orders,
  outbox,
  requestRefund,
} from '@fena/db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { COUPON_CODE, insertPendingOrder, readState, useTestDb } from './helpers';

describe('order transitions', () => {
  const ctx = useTestDb();

  describe('expireOrder', () => {
    it('expires an overdue order and releases its reservations', async () => {
      const orderId = await insertPendingOrder(ctx.db, {
        expiresInSeconds: -1,
        quantity: 3,
        couponCode: COUPON_CODE,
      });
      expect((await readState(ctx.db, orderId)).stock).toBe(57);

      expect(await expireOrder(ctx.db, orderId)).toBe('expired');

      const state = await readState(ctx.db, orderId);
      expect(state.order).toMatchObject({ paymentStatus: 'expired', status: 'cancelled' });
      expect(state.stock).toBe(60);
      expect(state.coupon.redeemedAt).toBeNull();
      expect(state.customer.abandonedOrdersCount).toBe(2);
    });

    it('is idempotent', async () => {
      const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: -1 });

      expect(await expireOrder(ctx.db, orderId)).toBe('expired');
      expect(await expireOrder(ctx.db, orderId)).toBe('skipped');

      const state = await readState(ctx.db, orderId);
      expect(state.stock).toBe(60);
      expect(state.customer.abandonedOrdersCount).toBe(2);
    });

    it('skips an order that is not due yet', async () => {
      const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: 600 });

      expect(await expireOrder(ctx.db, orderId)).toBe('skipped');

      const state = await readState(ctx.db, orderId);
      expect(state.order.paymentStatus).toBe('pending');
      expect(state.stock).toBe(58);
    });

    it('skips a paid order', async () => {
      const orderId = await insertPendingOrder(ctx.db, { expiresInSeconds: -1 });
      await ctx.db
        .update(orders)
        .set({ paymentStatus: 'paid', status: 'confirmed', paidAt: sql`now()` })
        .where(eq(orders.id, orderId));

      expect(await expireOrder(ctx.db, orderId)).toBe('skipped');

      const state = await readState(ctx.db, orderId);
      expect(state.order.paymentStatus).toBe('paid');
      expect(state.stock).toBe(58);
      expect(state.customer.abandonedOrdersCount).toBe(1);
    });
  });

  describe('expireOverdueOrders', () => {
    it('expires every overdue pending order and leaves the rest', async () => {
      const overdue = await Promise.all(
        [1, 2, 3].map(() => insertPendingOrder(ctx.db, { expiresInSeconds: -1, quantity: 1 })),
      );
      const current = await insertPendingOrder(ctx.db, { expiresInSeconds: 600, quantity: 1 });

      expect(await expireOverdueOrders(ctx.db)).toBe(3);
      expect(await expireOverdueOrders(ctx.db)).toBe(0);

      for (const orderId of overdue) {
        expect((await readState(ctx.db, orderId)).order.paymentStatus).toBe('expired');
      }
      const state = await readState(ctx.db, current);
      expect(state.order.paymentStatus).toBe('pending');
      expect(state.stock).toBe(59);
      expect(state.customer.abandonedOrdersCount).toBe(4);
    });
  });

  describe('refunds', () => {
    const insertPaidOrder = async () => {
      const orderId = await insertPendingOrder(ctx.db, {
        expiresInSeconds: 600,
        quantity: 3,
        couponCode: COUPON_CODE,
      });
      await ctx.db
        .update(orders)
        .set({ paymentStatus: 'paid', status: 'confirmed', paidAt: sql`now()` })
        .where(eq(orders.id, orderId));
      return orderId;
    };

    it('completes a requested refund and returns stock once', async () => {
      const orderId = await insertPaidOrder();

      expect(await requestRefund(ctx.db, orderId)).toBe('requested');
      expect((await readState(ctx.db, orderId)).order.paymentStatus).toBe('refund_pending');

      expect(await completeRefund(ctx.db, orderId)).toBe('refunded');
      expect(await completeRefund(ctx.db, orderId)).toBe('skipped');

      const state = await readState(ctx.db, orderId);
      expect(state.order).toMatchObject({ paymentStatus: 'refunded', status: 'refunded' });
      expect(state.order.refundedAt).not.toBeNull();
      expect(state.stock).toBe(60);
      expect(state.coupon.redeemedAt).not.toBeNull();
    });

    it('queues the refund email once', async () => {
      const orderId = await insertPaidOrder();
      await requestRefund(ctx.db, orderId);

      await completeRefund(ctx.db, orderId);
      await completeRefund(ctx.db, orderId);

      const messages = await ctx.db
        .select()
        .from(outbox)
        .where(eq(outbox.type, 'order.refund_email'));
      expect(messages).toHaveLength(1);
      expect(messages[0]!.payload).toEqual({ orderId });
      expect((await readState(ctx.db, orderId)).order.refundEmailStatus).toBe('pending');
    });

    it('returns stock once when two workers complete the same refund at once', async () => {
      const orderId = await insertPaidOrder();
      await requestRefund(ctx.db, orderId);

      const results = await Promise.all([
        completeRefund(ctx.db, orderId),
        completeRefund(ctx.db, orderId),
      ]);

      expect(results.sort()).toEqual(['refunded', 'skipped']);
      expect((await readState(ctx.db, orderId)).stock).toBe(60);
    });

    it('lets the sweeper finish refunds stuck in refund_pending', async () => {
      const stuck = await insertPaidOrder();
      const fresh = await insertPaidOrder();
      await requestRefund(ctx.db, stuck);
      await requestRefund(ctx.db, fresh);
      await ctx.db
        .update(orders)
        .set({ updatedAt: sql`now() - interval '10 minutes'` })
        .where(eq(orders.id, stuck));

      expect(await completeStaleRefunds(ctx.db, 5 * 60_000)).toBe(1);
      expect(await completeStaleRefunds(ctx.db, 5 * 60_000)).toBe(0);

      expect((await readState(ctx.db, stuck)).order.paymentStatus).toBe('refunded');
      expect((await readState(ctx.db, fresh)).order.paymentStatus).toBe('refund_pending');
    });

    it('does not refund an order that was not requested', async () => {
      const orderId = await insertPaidOrder();

      expect(await completeRefund(ctx.db, orderId)).toBe('skipped');
      expect((await readState(ctx.db, orderId)).stock).toBe(57);
    });

    it('only allows refund requests for paid orders', async () => {
      const pending = await insertPendingOrder(ctx.db, { expiresInSeconds: 600 });

      expect(await requestRefund(ctx.db, pending)).toBe('not_allowed');
      expect(await requestRefund(ctx.db, '00000000-0000-4000-8000-000000000000')).toBe('not_found');
    });
  });
});
