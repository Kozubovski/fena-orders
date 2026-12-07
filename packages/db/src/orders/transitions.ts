import { and, asc, eq, lte, sql } from 'drizzle-orm';
import type { Db } from '../index';
import { customers, discountCoupons, orderItems, orders, outbox, products } from '../schema';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function returnStock(tx: Tx, orderId: string) {
  const items = await tx
    .select({ productId: orderItems.productId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.productId));
  for (const item of items) {
    await tx
      .update(products)
      .set({ inStock: sql`${products.inStock} + ${item.quantity}` })
      .where(eq(products.id, item.productId));
  }
}

export type ExpireOrderResult = 'expired' | 'skipped';

export async function expireOrder(db: Db, orderId: string): Promise<ExpireOrderResult> {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({ paymentStatus: 'expired', status: 'cancelled', updatedAt: sql`now()` })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.paymentStatus, 'pending'),
          lte(orders.expiresAt, sql`now()`),
        ),
      )
      .returning({ customerId: orders.customerId, couponCode: orders.couponCode });
    if (!order) {
      return 'skipped';
    }

    await returnStock(tx, orderId);

    if (order.couponCode) {
      await tx
        .update(discountCoupons)
        .set({ redeemedAt: null })
        .where(
          and(
            eq(discountCoupons.customerId, order.customerId),
            eq(discountCoupons.code, order.couponCode),
          ),
        );
    }

    await tx
      .update(customers)
      .set({ abandonedOrdersCount: sql`${customers.abandonedOrdersCount} + 1` })
      .where(eq(customers.id, order.customerId));

    return 'expired';
  });
}

export async function expireOverdueOrders(db: Db, limit = 100): Promise<number> {
  const overdue = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.paymentStatus, 'pending'), lte(orders.expiresAt, sql`now()`)))
    .orderBy(asc(orders.expiresAt))
    .limit(limit);

  let expired = 0;
  for (const { id } of overdue) {
    if ((await expireOrder(db, id)) === 'expired') {
      expired += 1;
    }
  }
  return expired;
}

export type RequestRefundResult = 'requested' | 'not_allowed' | 'not_found';

export async function requestRefund(db: Db, orderId: string): Promise<RequestRefundResult> {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({ paymentStatus: 'refund_pending', updatedAt: sql`now()` })
      .where(and(eq(orders.id, orderId), eq(orders.paymentStatus, 'paid')))
      .returning({ id: orders.id });
    if (order) {
      await tx.insert(outbox).values({ type: 'order.refund_requested', payload: { orderId } });
      return 'requested';
    }

    const [existing] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, orderId));
    return existing ? 'not_allowed' : 'not_found';
  });
}

export type CompleteRefundResult = 'refunded' | 'skipped';

export async function completeRefund(db: Db, orderId: string): Promise<CompleteRefundResult> {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({
        paymentStatus: 'refunded',
        status: 'refunded',
        refundEmailStatus: 'pending',
        refundedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(orders.id, orderId), eq(orders.paymentStatus, 'refund_pending')))
      .returning({ id: orders.id });
    if (!order) {
      return 'skipped';
    }

    await returnStock(tx, orderId);
    await tx.insert(outbox).values({ type: 'order.refund_email', payload: { orderId } });
    return 'refunded';
  });
}

export async function completeStaleRefunds(
  db: Db,
  staleAfterMs: number,
  limit = 100,
): Promise<number> {
  const stale = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.paymentStatus, 'refund_pending'),
        lte(orders.updatedAt, sql`now() - make_interval(secs => ${staleAfterMs / 1000})`),
      ),
    )
    .orderBy(asc(orders.updatedAt))
    .limit(limit);

  let refunded = 0;
  for (const { id } of stale) {
    if ((await completeRefund(db, id)) === 'refunded') {
      refunded += 1;
    }
  }
  return refunded;
}
