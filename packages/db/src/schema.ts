import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const countryEnum = pgEnum('country', ['GB', 'IE']);
export const currencyEnum = pgEnum('currency', ['GBP', 'EUR']);
export const productCategoryEnum = pgEnum('product_category', ['furniture', 'electronics']);
export const orderStatusEnum = pgEnum('order_status', [
  'pending',
  'confirmed',
  'cancelled',
  'refunded',
]);
export const paymentStatusEnum = pgEnum('payment_status', [
  'pending',
  'paid',
  'expired',
  'refund_pending',
  'refunded',
]);
export const emailStatusEnum = pgEnum('email_status', [
  'not_required',
  'pending',
  'sent',
  'failed',
]);
export const paymentOutcomeEnum = pgEnum('payment_outcome', ['succeeded', 'failed']);

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const customers = pgTable(
  'customers',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull(),
    deliveryCountry: countryEnum().notNull(),
    orderCurrency: currencyEnum().notNull(),
    completedOrdersCount: integer().notNull().default(0),
    abandonedOrdersCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('customers_email_lower_idx').on(sql`lower(${t.email})`)],
);

export const discountCoupons = pgTable(
  'discount_coupons',
  {
    id: uuid().primaryKey().defaultRandom(),
    customerId: text()
      .notNull()
      .references(() => customers.id),
    code: text().notNull(),
    expired: boolean().notNull().default(false),
    discountPercentage: integer().notNull(),
    category: productCategoryEnum(),
    redeemedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('discount_coupons_customer_code_idx').on(t.customerId, t.code),
    check('discount_coupons_percentage_check', sql`${t.discountPercentage} between 1 and 100`),
  ],
);

export const products = pgTable(
  'products',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    shortDescription: text().notNull(),
    inStock: integer().notNull(),
    allowSellingWhenOutOfStock: boolean().notNull().default(false),
    category: productCategoryEnum(),
    priceGbpMinor: integer(),
    priceEurMinor: integer(),
    createdAt: createdAt(),
  },
  (t) => [
    check('products_price_gbp_check', sql`${t.priceGbpMinor} >= 0`),
    check('products_price_eur_check', sql`${t.priceEurMinor} >= 0`),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    customerId: text()
      .notNull()
      .references(() => customers.id),
    email: text().notNull(),
    currency: currencyEnum().notNull(),
    deliveryCountry: countryEnum().notNull(),
    vatRateBps: integer().notNull(),
    couponCode: text(),
    discountPercentage: integer(),
    subtotalMinor: integer().notNull(),
    discountMinor: integer().notNull(),
    vatMinor: integer().notNull(),
    totalMinor: integer().notNull(),
    status: orderStatusEnum().notNull().default('pending'),
    paymentStatus: paymentStatusEnum().notNull().default('pending'),
    emailStatus: emailStatusEnum().notNull().default('not_required'),
    refundEmailStatus: emailStatusEnum().notNull().default('not_required'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    paidAt: timestamp({ withTimezone: true }),
    refundedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('orders_customer_created_idx').on(t.customerId, t.createdAt.desc()),
    index('orders_pending_expires_idx')
      .on(t.expiresAt)
      .where(sql`${t.paymentStatus} = 'pending'`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: text()
      .notNull()
      .references(() => products.id),
    productName: text().notNull(),
    category: productCategoryEnum(),
    unitPriceMinor: integer().notNull(),
    quantity: integer().notNull(),
    lineSubtotalMinor: integer().notNull(),
    lineDiscountMinor: integer().notNull(),
    lineVatMinor: integer().notNull(),
    lineTotalMinor: integer().notNull(),
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    check('order_items_quantity_check', sql`${t.quantity} > 0`),
  ],
);

export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    outcome: paymentOutcomeEnum().notNull(),
    failureReason: text(),
    createdAt: createdAt(),
  },
  (t) => [index('payment_attempts_order_idx').on(t.orderId)],
);

export const outbox = pgTable(
  'outbox',
  {
    id: uuid().primaryKey().defaultRandom(),
    type: text().notNull(),
    payload: jsonb().notNull(),
    availableAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    dispatchedAt: timestamp({ withTimezone: true }),
    attempts: integer().notNull().default(0),
    lastError: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('outbox_pending_available_idx')
      .on(t.availableAt)
      .where(sql`${t.dispatchedAt} is null`),
  ],
);

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;
export type DiscountCoupon = typeof discountCoupons.$inferSelect;
export type NewDiscountCoupon = typeof discountCoupons.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
export type PaymentAttempt = typeof paymentAttempts.$inferSelect;
export type NewPaymentAttempt = typeof paymentAttempts.$inferInsert;
export type OutboxMessage = typeof outbox.$inferSelect;
export type NewOutboxMessage = typeof outbox.$inferInsert;
