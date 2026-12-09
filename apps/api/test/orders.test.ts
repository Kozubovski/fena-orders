import { orderItems, orders, outbox } from '@fena/db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { stockOf, useTestApp } from './helpers';

const OLIVER = 'oliver.bennett@example.co.uk';
const AOIFE = 'aoife.murphy@example.ie';
const JAMES = 'james.whitfield@example.co.uk';
const EMILY = 'emily.clarke@example.co.uk';

describe('orders API', () => {
  const ctx = useTestApp();

  const post = (url: string, payload: object) => ctx.app.inject({ method: 'POST', url, payload });

  it.each(['/orders/quote', '/orders'])(
    '%s rejects more than 50 input lines without writes',
    async (url) => {
      const response = await post(url, {
        email: OLIVER,
        items: Array.from({ length: 51 }, () => ({ productId: 'prod_001', quantity: 1 })),
      });

      expect(response.statusCode).toBe(400);
      expect(await stockOf(ctx.app, 'prod_001')).toBe(12);
      expect(await ctx.app.db.select().from(orders)).toHaveLength(0);
      expect(await ctx.app.db.select().from(orderItems)).toHaveLength(0);
      expect(await ctx.app.db.select().from(outbox)).toHaveLength(0);
    },
  );

  describe('GET /products', () => {
    it('returns availability without exposing exact stock', async () => {
      const response = await ctx.app.inject({ method: 'GET', url: '/products' });
      const body = response.json<Record<string, unknown>[]>();
      const byId = new Map(body.map((product) => [product.id, product]));

      expect(response.statusCode).toBe(200);
      expect(body).toHaveLength(12);
      expect(byId.get('prod_009')).toMatchObject({ availability: 'in_stock' });
      expect(byId.get('prod_007')).toMatchObject({ availability: 'out_of_stock' });
      expect(byId.get('prod_008')).toMatchObject({ availability: 'backorder' });
      expect(byId.get('prod_004')).toMatchObject({ priceList: { gbpMinor: 15900 } });
      expect(body.every((product) => !('inStock' in product))).toBe(true);
    });
  });

  describe('POST /orders/quote', () => {
    it('quotes a GB customer in GBP with 20% VAT', async () => {
      const response = await post('/orders/quote', {
        email: OLIVER,
        items: [
          { productId: 'prod_001', quantity: 1 },
          { productId: 'prod_006', quantity: 2 },
        ],
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        customer: { name: 'Oliver Bennett', currency: 'GBP', deliveryCountry: 'GB' },
        quote: { vatRateBps: 2000, subtotalMinor: 145700, vatMinor: 29140, totalMinor: 174840 },
      });
    });

    it('quotes an IE customer in EUR with 23% VAT', async () => {
      const response = await post('/orders/quote', {
        email: AOIFE,
        items: [{ productId: 'prod_001', quantity: 1 }],
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().quote).toMatchObject({
        currency: 'EUR',
        vatRateBps: 2300,
        subtotalMinor: 104900,
        vatMinor: 24127,
        totalMinor: 129027,
      });
    });

    it('does not write anything', async () => {
      await post('/orders/quote', {
        email: OLIVER,
        items: [{ productId: 'prod_009', quantity: 1 }],
      });

      expect(await stockOf(ctx.app, 'prod_009')).toBe(1);
      expect(await ctx.app.db.select().from(orders)).toHaveLength(0);
    });
  });

  describe('unknown customer', () => {
    it.each(['/orders/quote', '/orders'])('%s returns 404 customer_not_found', async (url) => {
      const response = await post(url, {
        email: 'nobody@example.com',
        items: [{ productId: 'prod_001', quantity: 1 }],
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('customer_not_found');
    });
  });

  describe('POST /orders', () => {
    it('creates a pending order, reserves stock and schedules expiry', async () => {
      const response = await post('/orders', {
        email: 'Oliver.Bennett@Example.co.uk',
        items: [
          { productId: 'prod_001', quantity: 1 },
          { productId: 'prod_006', quantity: 2 },
        ],
      });
      const order = response.json();

      expect(response.statusCode).toBe(201);
      expect(order).toMatchObject({
        email: OLIVER,
        customer: { id: 'cust_001', name: 'Oliver Bennett' },
        currency: 'GBP',
        deliveryCountry: 'GB',
        status: 'pending',
        paymentStatus: 'pending',
        emailStatus: 'not_required',
        refundEmailStatus: 'not_required',
        totalMinor: 174840,
        paymentAttempts: [],
      });
      expect(order.items).toHaveLength(2);
      expect(Date.parse(order.expiresAt) - Date.parse(order.createdAt)).toBe(10 * 60 * 1000);

      expect(await stockOf(ctx.app, 'prod_001')).toBe(11);
      expect(await stockOf(ctx.app, 'prod_006')).toBe(58);
      expect(
        await ctx.app.db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      ).toHaveLength(2);

      const [message] = await ctx.app.db.select().from(outbox);
      expect(message).toMatchObject({
        type: 'order.expiry_scheduled',
        payload: { orderId: order.id, expiresAt: order.expiresAt },
        dispatchedAt: null,
      });
    });

    it('rejects insufficient stock and rolls back every item', async () => {
      const response = await post('/orders', {
        email: OLIVER,
        items: [
          { productId: 'prod_001', quantity: 1 },
          { productId: 'prod_007', quantity: 1 },
        ],
      });

      expect(response.statusCode).toBe(409);
      expect(response.json().error).toMatchObject({
        code: 'insufficient_stock',
        details: { productId: 'prod_007' },
      });
      expect(await stockOf(ctx.app, 'prod_001')).toBe(12);
      expect(await ctx.app.db.select().from(orders)).toHaveLength(0);
    });

    it('allows backorder products with no stock', async () => {
      const response = await post('/orders', {
        email: OLIVER,
        items: [{ productId: 'prod_008', quantity: 3 }],
      });

      expect(response.statusCode).toBe(201);
      expect(await stockOf(ctx.app, 'prod_008')).toBe(-3);
    });

    it('sells the last unit only once under concurrent orders', async () => {
      const responses = await Promise.all(
        [OLIVER, EMILY].map((email) =>
          post('/orders', { email, items: [{ productId: 'prod_009', quantity: 1 }] }),
        ),
      );

      expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
      expect(await stockOf(ctx.app, 'prod_009')).toBe(0);
      expect(await ctx.app.db.select().from(orders)).toHaveLength(1);
    });

    it('rejects a product priced only in another currency', async () => {
      const response = await post('/orders', {
        email: AOIFE,
        items: [{ productId: 'prod_004', quantity: 1 }],
      });

      expect(response.statusCode).toBe(422);
      expect(response.json().error).toMatchObject({
        code: 'price_unavailable',
        details: { productId: 'prod_004' },
      });
      expect(await stockOf(ctx.app, 'prod_004')).toBe(8);
    });
  });

  describe('coupons', () => {
    it("rejects another customer's coupon", async () => {
      const response = await post('/orders', {
        email: OLIVER,
        items: [{ productId: 'prod_006', quantity: 1 }],
        couponCode: 'TECH20',
      });

      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('coupon_not_found');
    });

    it('rejects an expired coupon', async () => {
      const response = await post('/orders/quote', {
        email: JAMES,
        items: [{ productId: 'prod_006', quantity: 1 }],
        couponCode: 'summer25',
      });

      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('coupon_expired');
    });

    it('rejects a category coupon with no matching items', async () => {
      const response = await post('/orders/quote', {
        email: OLIVER,
        items: [{ productId: 'prod_006', quantity: 1 }],
        couponCode: 'SOFA15',
      });

      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('coupon_not_applicable');
    });

    it('applies a coupon once and rejects it on a second order', async () => {
      const order = { email: OLIVER, items: [{ productId: 'prod_006', quantity: 1 }] };

      const first = await post('/orders', { ...order, couponCode: 'WELCOME10' });
      const second = await post('/orders', { ...order, couponCode: 'WELCOME10' });
      const quote = await post('/orders/quote', { ...order, couponCode: 'WELCOME10' });

      expect(first.statusCode).toBe(201);
      expect(first.json()).toMatchObject({
        coupon: { code: 'WELCOME10', discountPercentage: 10 },
        discountMinor: 2790,
      });
      expect(second.statusCode).toBe(409);
      expect(second.json().error.code).toBe('coupon_already_used');
      expect(quote.statusCode).toBe(409);
      expect(await stockOf(ctx.app, 'prod_006')).toBe(59);
    });
  });

  describe('GET /orders', () => {
    it('lists orders newest first and filters by email', async () => {
      const first = await post('/orders', {
        email: OLIVER,
        items: [{ productId: 'prod_010', quantity: 2 }],
      });
      const second = await post('/orders', {
        email: OLIVER,
        items: [{ productId: 'prod_012', quantity: 1 }],
      });
      await post('/orders', { email: AOIFE, items: [{ productId: 'prod_010', quantity: 1 }] });

      const all = await ctx.app.inject({ method: 'GET', url: '/orders' });
      const filtered = await ctx.app.inject({
        method: 'GET',
        url: `/orders?email=${encodeURIComponent('OLIVER.bennett@example.co.uk')}`,
      });

      expect(all.json().orders).toHaveLength(3);
      expect(all.json().nextCursor).toBeNull();
      expect(filtered.json().orders.map((order: { id: string }) => order.id)).toEqual([
        second.json().id,
        first.json().id,
      ]);
      expect(filtered.json().orders[1]).toMatchObject({ itemCount: 2, paymentStatus: 'pending' });
    });

    it('pages through orders with a cursor without gaps or repeats', async () => {
      const created: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        const response = await post('/orders', {
          email: OLIVER,
          items: [{ productId: 'prod_010', quantity: 1 }],
        });
        created.unshift(response.json().id);
      }

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor ? `&cursor=${cursor}` : '';
        const page = await ctx.app.inject({ method: 'GET', url: `/orders?limit=2${query}` });
        const body = page.json();
        expect(body.orders.length).toBeLessThanOrEqual(2);
        seen.push(...body.orders.map((order: { id: string }) => order.id));
        cursor = body.nextCursor;
      } while (cursor);

      expect(seen).toEqual(created);
    });

    it('returns 400 for a malformed cursor', async () => {
      const response = await ctx.app.inject({ method: 'GET', url: '/orders?cursor=abc' });

      expect(response.statusCode).toBe(400);
    });

    it('returns order details by id', async () => {
      const created = await post('/orders', {
        email: OLIVER,
        items: [{ productId: 'prod_010', quantity: 2 }],
      });

      const response = await ctx.app.inject({
        method: 'GET',
        url: `/orders/${created.json().id}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(created.json());
    });

    it('returns 404 for an unknown order id', async () => {
      const response = await ctx.app.inject({
        method: 'GET',
        url: '/orders/00000000-0000-4000-8000-000000000000',
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('order_not_found');
    });

    it('returns 400 for a malformed order id', async () => {
      const response = await ctx.app.inject({ method: 'GET', url: '/orders/not-a-uuid' });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('validation_error');
    });
  });

  describe('validation', () => {
    it('returns 400 with the error body shape', async () => {
      const response = await post('/orders', { email: 'not-an-email', items: [] });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: 'validation_error',
          message: expect.any(String),
          details: expect.any(Array),
        },
      });
    });

    it('rejects duplicate lines that add up to more than 100 units', async () => {
      const response = await post('/orders/quote', {
        email: OLIVER,
        items: [
          { productId: 'prod_001', quantity: 100 },
          { productId: 'prod_001', quantity: 100 },
        ],
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('validation_error');
      expect(JSON.stringify(response.json().error.details)).toContain(
        'Total quantity for prod_001 must be at most 100',
      );
    });
  });
});
