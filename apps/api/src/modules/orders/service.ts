import {
  customers,
  discountCoupons,
  expireOrder,
  orderItems,
  requestRefund,
  orders,
  outbox,
  paymentAttempts,
  products,
  type Customer,
  type Db,
  type DiscountCoupon,
  type Product,
} from '@fena/db';
import {
  calculateQuote,
  isAvailableForQuantity,
  type OrderItemInput,
  type PaymentOutcome,
  type PricingProduct,
  type Quote,
  type QuoteRequest,
} from '@fena/shared';
import { and, asc, desc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { AppError } from '../../errors';
import type { OrderDetail, OrderList, PaymentResponse, QuoteResponse } from './schemas';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type DbOrTx = Db | Tx;

function mergeItems(items: OrderItemInput[]): OrderItemInput[] {
  const quantities = new Map<string, number>();
  for (const item of items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }
  return [...quantities]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

function toPricingProduct(product: Product): PricingProduct {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    priceList: {
      gbpMinor: product.priceGbpMinor ?? undefined,
      eurMinor: product.priceEurMinor ?? undefined,
    },
  };
}

async function findCustomerByEmail(db: DbOrTx, email: string) {
  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(sql`lower(${customers.email})`, email.toLowerCase()));
  if (!customer) {
    throw new AppError('customer_not_found', 'No customer exists with this email address');
  }
  return customer;
}

async function findCoupon(db: DbOrTx, customerId: string, code: string) {
  const [coupon] = await db
    .select()
    .from(discountCoupons)
    .where(and(eq(discountCoupons.customerId, customerId), eq(discountCoupons.code, code)));
  return coupon;
}

function assertCouponUsable(coupon: DiscountCoupon | undefined): asserts coupon {
  if (!coupon) {
    throw new AppError('coupon_not_found', 'This coupon does not exist for this customer');
  }
  if (coupon.expired) {
    throw new AppError('coupon_expired', 'This coupon has expired');
  }
  if (coupon.redeemedAt) {
    throw new AppError('coupon_already_used', 'This coupon has already been used');
  }
}

function priceOrder(
  customer: Customer,
  items: OrderItemInput[],
  productsById: Map<string, Product>,
  coupon: DiscountCoupon | undefined,
): Quote {
  const result = calculateQuote({
    currency: customer.orderCurrency,
    country: customer.deliveryCountry,
    coupon: coupon ?? null,
    lines: items.map((item) => ({
      product: toPricingProduct(productsById.get(item.productId)!),
      quantity: item.quantity,
    })),
  });
  if (result.ok) {
    return result.quote;
  }
  const { error } = result;
  switch (error.code) {
    case 'price_unavailable':
      throw new AppError('price_unavailable', `Product is not sold in ${customer.orderCurrency}`, {
        productId: error.productId,
      });
    case 'invalid_quantity':
      throw new AppError('invalid_quantity', 'Quantity must be a positive integer', {
        productId: error.productId,
      });
    case 'coupon_not_applicable':
      throw new AppError('coupon_not_applicable', 'This coupon does not apply to any item');
    case 'coupon_expired':
      throw new AppError('coupon_expired', 'This coupon has expired');
    case 'empty_cart':
      throw new AppError('empty_cart', 'The order must contain at least one item');
  }
}

export async function quoteOrder(db: Db, request: QuoteRequest): Promise<QuoteResponse> {
  const customer = await findCustomerByEmail(db, request.email);
  const items = mergeItems(request.items);

  const rows = await db
    .select()
    .from(products)
    .where(
      inArray(
        products.id,
        items.map((item) => item.productId),
      ),
    );
  const productsById = new Map(rows.map((row) => [row.id, row]));
  const missing = items.find((item) => !productsById.has(item.productId));
  if (missing) {
    throw new AppError('product_not_found', 'Product does not exist', {
      productId: missing.productId,
    });
  }

  let coupon: DiscountCoupon | undefined;
  if (request.couponCode) {
    coupon = await findCoupon(db, customer.id, request.couponCode);
    assertCouponUsable(coupon);
  }

  const quote = priceOrder(customer, items, productsById, coupon);

  const unavailable = items.find(
    (item) => !isAvailableForQuantity(productsById.get(item.productId)!, item.quantity),
  );
  if (unavailable) {
    throw new AppError('insufficient_stock', 'Not enough stock for this product', {
      productId: unavailable.productId,
    });
  }

  return {
    customer: {
      name: customer.name,
      currency: customer.orderCurrency,
      deliveryCountry: customer.deliveryCountry,
    },
    quote,
  };
}

async function reserveStock(tx: Tx, item: OrderItemInput): Promise<Product> {
  const [product] = await tx
    .update(products)
    .set({ inStock: sql`${products.inStock} - ${item.quantity}` })
    .where(
      and(
        eq(products.id, item.productId),
        or(gte(products.inStock, item.quantity), eq(products.allowSellingWhenOutOfStock, true)),
      ),
    )
    .returning();
  if (product) {
    return product;
  }

  const [exists] = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, item.productId));
  throw exists
    ? new AppError('insufficient_stock', 'Not enough stock for this product', {
        productId: item.productId,
      })
    : new AppError('product_not_found', 'Product does not exist', { productId: item.productId });
}

async function reserveCoupon(tx: Tx, customerId: string, code: string): Promise<DiscountCoupon> {
  const [coupon] = await tx
    .update(discountCoupons)
    .set({ redeemedAt: sql`now()` })
    .where(
      and(
        eq(discountCoupons.customerId, customerId),
        eq(discountCoupons.code, code),
        isNull(discountCoupons.redeemedAt),
        eq(discountCoupons.expired, false),
      ),
    )
    .returning();
  if (coupon) {
    return coupon;
  }
  const existing = await findCoupon(tx, customerId, code);
  assertCouponUsable(existing);
  throw new AppError('coupon_already_used', 'This coupon has already been used');
}

export async function createOrder(
  db: Db,
  request: QuoteRequest,
  paymentTimeoutMinutes: number,
): Promise<OrderDetail> {
  const orderId = await db.transaction(async (tx) => {
    const customer = await findCustomerByEmail(tx, request.email);
    const items = mergeItems(request.items);

    const productsById = new Map<string, Product>();
    for (const item of items) {
      productsById.set(item.productId, await reserveStock(tx, item));
    }

    const coupon = request.couponCode
      ? await reserveCoupon(tx, customer.id, request.couponCode)
      : undefined;

    const quote = priceOrder(customer, items, productsById, coupon);

    const [order] = await tx
      .insert(orders)
      .values({
        customerId: customer.id,
        email: request.email,
        currency: quote.currency,
        deliveryCountry: quote.country,
        vatRateBps: quote.vatRateBps,
        couponCode: quote.coupon?.code ?? null,
        discountPercentage: quote.coupon?.discountPercentage ?? null,
        subtotalMinor: quote.subtotalMinor,
        discountMinor: quote.discountMinor,
        vatMinor: quote.vatMinor,
        totalMinor: quote.totalMinor,
        expiresAt: sql`now() + make_interval(mins => ${paymentTimeoutMinutes})`,
      })
      .returning({ id: orders.id, expiresAt: orders.expiresAt });

    await tx.insert(orderItems).values(
      quote.lines.map((line) => ({
        orderId: order!.id,
        productId: line.productId,
        productName: line.productName,
        category: line.category,
        unitPriceMinor: line.unitPriceMinor,
        quantity: line.quantity,
        lineSubtotalMinor: line.subtotalMinor,
        lineDiscountMinor: line.discountMinor,
        lineVatMinor: line.vatMinor,
        lineTotalMinor: line.totalMinor,
      })),
    );

    await tx.insert(outbox).values({
      type: 'order.expiry_scheduled',
      payload: { orderId: order!.id, expiresAt: order!.expiresAt.toISOString() },
    });

    return order!.id;
  });

  return getOrder(db, orderId);
}

export async function listOrders(
  db: Db,
  query: { email?: string; limit: number; cursor?: string },
): Promise<OrderList> {
  // Keyset on (created_at, id): the cursor is the last id of the previous page.
  const afterCursor = query.cursor
    ? sql`(${orders.createdAt}, ${orders.id}) < (
        select o.created_at, o.id from ${orders} o where o.id = ${query.cursor}
      )`
    : undefined;
  const rows = await db
    .select({
      id: orders.id,
      email: orders.email,
      currency: orders.currency,
      totalMinor: orders.totalMinor,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      emailStatus: orders.emailStatus,
      refundEmailStatus: orders.refundEmailStatus,
      createdAt: orders.createdAt,
      expiresAt: orders.expiresAt,
      itemCount: sql<number>`(
        select coalesce(sum(oi.quantity), 0)::int
        from ${orderItems} oi
        where oi.order_id = ${orders}.id
      )`,
    })
    .from(orders)
    .where(and(query.email ? eq(orders.email, query.email) : undefined, afterCursor))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(query.limit + 1);

  const page = rows.slice(0, query.limit);
  return {
    orders: page.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
    nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
  };
}

export async function getOrder(db: Db, id: string): Promise<OrderDetail> {
  const [row] = await db
    .select({ order: orders, customerName: customers.name })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(eq(orders.id, id));
  if (!row) {
    throw new AppError('order_not_found', 'Order not found');
  }

  const [items, attempts] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.productId)),
    db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, id))
      .orderBy(asc(paymentAttempts.createdAt)),
  ]);

  const { order } = row;
  return {
    id: order.id,
    customer: { id: order.customerId, name: row.customerName },
    email: order.email,
    currency: order.currency,
    deliveryCountry: order.deliveryCountry,
    vatRateBps: order.vatRateBps,
    coupon:
      order.couponCode && order.discountPercentage !== null
        ? { code: order.couponCode, discountPercentage: order.discountPercentage }
        : null,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    vatMinor: order.vatMinor,
    totalMinor: order.totalMinor,
    status: order.status,
    paymentStatus: order.paymentStatus,
    emailStatus: order.emailStatus,
    refundEmailStatus: order.refundEmailStatus,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    expiresAt: order.expiresAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    refundedAt: order.refundedAt?.toISOString() ?? null,
    items: items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      category: item.category,
      unitPriceMinor: item.unitPriceMinor,
      quantity: item.quantity,
      subtotalMinor: item.lineSubtotalMinor,
      discountMinor: item.lineDiscountMinor,
      vatMinor: item.lineVatMinor,
      totalMinor: item.lineTotalMinor,
    })),
    paymentAttempts: attempts.map((attempt) => ({
      id: attempt.id,
      outcome: attempt.outcome,
      failureReason: attempt.failureReason,
      createdAt: attempt.createdAt.toISOString(),
    })),
  };
}

const CARD_DECLINED = 'card_declined';

function isPayable(orderId: string) {
  return and(
    eq(orders.id, orderId),
    eq(orders.paymentStatus, 'pending'),
    gt(orders.expiresAt, sql`now()`),
  );
}

async function rejectPayment(db: Db, orderId: string): Promise<never> {
  const [order] = await db
    .select({
      paymentStatus: orders.paymentStatus,
      overdue: sql<boolean>`${orders.expiresAt} <= now()`,
    })
    .from(orders)
    .where(eq(orders.id, orderId));
  if (!order) {
    throw new AppError('order_not_found', 'Order not found');
  }

  const overduePending = order.paymentStatus === 'pending' && order.overdue;
  if (overduePending) {
    await expireOrder(db, orderId);
  }
  if (overduePending || order.paymentStatus === 'expired') {
    throw new AppError('order_expired', 'The payment window for this order has closed');
  }
  throw new AppError('payment_not_allowed', 'This order cannot be paid', {
    paymentStatus: order.paymentStatus,
  });
}

export async function payOrder(
  db: Db,
  orderId: string,
  outcome: PaymentOutcome,
): Promise<PaymentResponse> {
  const attempt = await db.transaction(async (tx) => {
    if (outcome === 'failure') {
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(isPayable(orderId))
        .for('update');
      if (!order) {
        return null;
      }
      await tx
        .insert(paymentAttempts)
        .values({ orderId, outcome: 'failed', failureReason: CARD_DECLINED });
      return { outcome, failureReason: CARD_DECLINED };
    }

    const [order] = await tx
      .update(orders)
      .set({
        paymentStatus: 'paid',
        status: 'confirmed',
        emailStatus: 'pending',
        paidAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(isPayable(orderId))
      .returning({ customerId: orders.customerId });
    if (!order) {
      return null;
    }
    await tx.insert(paymentAttempts).values({ orderId, outcome: 'succeeded' });
    await tx
      .update(customers)
      .set({ completedOrdersCount: sql`${customers.completedOrdersCount} + 1` })
      .where(eq(customers.id, order.customerId));
    await tx.insert(outbox).values({ type: 'order.confirmation_email', payload: { orderId } });
    return { outcome, failureReason: null };
  });

  if (!attempt) {
    return rejectPayment(db, orderId);
  }
  return { order: await getOrder(db, orderId), attempt };
}

export async function refundOrder(db: Db, orderId: string): Promise<OrderDetail> {
  const result = await requestRefund(db, orderId);
  if (result === 'not_found') {
    throw new AppError('order_not_found', 'Order not found');
  }
  if (result === 'not_allowed') {
    throw new AppError('refund_not_allowed', 'Only paid orders can be refunded');
  }
  return getOrder(db, orderId);
}
