import {
  createDb,
  customers,
  discountCoupons,
  orderItems,
  orders,
  products,
  type Db,
} from '@fena/db';
import { seedDatabase } from '@fena/db/seed';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';

export const CUSTOMER_ID = 'cust_001';
export const PRODUCT_ID = 'prod_006';
export const COUPON_CODE = 'WELCOME10';

export function useTestDb() {
  const context = {} as { db: Db };
  let close: () => Promise<void>;

  beforeAll(() => {
    const { db, pool } = createDb(inject('databaseUrl'));
    context.db = db;
    close = () => pool.end();
  });

  beforeEach(async () => {
    await seedDatabase(context.db);
  });

  afterAll(async () => {
    await close?.();
  });

  return context;
}

export async function insertPendingOrder(
  db: Db,
  options: { expiresInSeconds: number; quantity?: number; couponCode?: string },
): Promise<string> {
  const quantity = options.quantity ?? 2;
  return db.transaction(async (tx) => {
    await tx
      .update(products)
      .set({ inStock: sql`${products.inStock} - ${quantity}` })
      .where(eq(products.id, PRODUCT_ID));
    if (options.couponCode) {
      await tx
        .update(discountCoupons)
        .set({ redeemedAt: sql`now()` })
        .where(
          and(
            eq(discountCoupons.customerId, CUSTOMER_ID),
            eq(discountCoupons.code, options.couponCode),
          ),
        );
    }

    const [order] = await tx
      .insert(orders)
      .values({
        customerId: CUSTOMER_ID,
        email: 'oliver.bennett@example.co.uk',
        currency: 'GBP',
        deliveryCountry: 'GB',
        vatRateBps: 2000,
        couponCode: options.couponCode ?? null,
        subtotalMinor: 1000 * quantity,
        discountMinor: 0,
        vatMinor: 200 * quantity,
        totalMinor: 1200 * quantity,
        expiresAt: sql`now() + make_interval(secs => ${options.expiresInSeconds})`,
      })
      .returning({ id: orders.id });

    await tx.insert(orderItems).values({
      orderId: order!.id,
      productId: PRODUCT_ID,
      productName: 'Test product',
      unitPriceMinor: 1000,
      quantity,
      lineSubtotalMinor: 1000 * quantity,
      lineDiscountMinor: 0,
      lineVatMinor: 200 * quantity,
      lineTotalMinor: 1200 * quantity,
    });
    return order!.id;
  });
}

export async function readState(db: Db, orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  const [product] = await db.select().from(products).where(eq(products.id, PRODUCT_ID));
  const [customer] = await db.select().from(customers).where(eq(customers.id, CUSTOMER_ID));
  const [coupon] = await db
    .select()
    .from(discountCoupons)
    .where(and(eq(discountCoupons.customerId, CUSTOMER_ID), eq(discountCoupons.code, COUPON_CODE)));
  return { order: order!, stock: product!.inStock, customer: customer!, coupon: coupon! };
}
