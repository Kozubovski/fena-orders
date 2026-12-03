import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import type { Db } from './index';
import { customers, discountCoupons, products } from './schema';
import {
  sourceCustomersSchema,
  sourceProductsSchema,
  type SourceCustomer,
  type SourceProduct,
} from './seed-schema';

const SEED_DIR = new URL('../seed/', import.meta.url);

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(file, SEED_DIR), 'utf8'));
}

export async function loadSeedData(): Promise<{
  customers: SourceCustomer[];
  products: SourceProduct[];
}> {
  return {
    customers: sourceCustomersSchema.parse(await readJson('customers.json')),
    products: sourceProductsSchema.parse(await readJson('products.json')),
  };
}

export async function seedDatabase(db: Db) {
  const data = await loadSeedData();

  const customerRows = data.customers.map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    deliveryCountry: c.deliveryCountry,
    orderCurrency: c.orderCurrency,
    completedOrdersCount: c.completedOrdersCount,
    abandonedOrdersCount: c.abandonedOrdersCount,
  }));

  const couponRows = data.customers.flatMap((c) =>
    c.discountCoupons.map((coupon) => ({
      customerId: c.id,
      code: coupon.code,
      expired: coupon.expired,
      discountPercentage: coupon.discountPercentage,
      category: coupon.category,
    })),
  );

  const productRows = data.products.map((p) => ({
    id: p.id,
    name: p.name,
    shortDescription: p.shortDescription,
    inStock: p.inStock,
    allowSellingWhenOutOfStock: p.allowSellingWhenOutOfStock,
    category: p.category,
    priceGbpMinor: p.priceList.gbpMinor ?? null,
    priceEurMinor: p.priceList.eurMinor ?? null,
  }));

  await db.transaction(async (tx) => {
    await tx.execute(sql`
      truncate table
        outbox, payment_attempts, order_items, orders,
        discount_coupons, products, customers
      restart identity cascade
    `);
    await tx.insert(customers).values(customerRows);
    if (couponRows.length > 0) {
      await tx.insert(discountCoupons).values(couponRows);
    }
    await tx.insert(products).values(productRows);
  });

  return {
    customers: customerRows.length,
    coupons: couponRows.length,
    products: productRows.length,
  };
}
