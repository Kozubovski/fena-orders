import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { describe, expect, inject, it } from 'vitest';
import { useTestApp } from './helpers';

const EMILY = 'emily.clarke@example.co.uk';

describe('dev tools API', () => {
  const ctx = useTestApp();

  const send = (method: 'POST' | 'PATCH', url: string, payload: object) =>
    ctx.app.inject({ method, url, payload });
  const quote = (couponCode: string) =>
    send('POST', '/orders/quote', {
      email: EMILY,
      items: [{ productId: 'prod_001', quantity: 1 }],
      couponCode,
    });

  it('lists customers with their coupons', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/dev/customers' });
    expect(response.statusCode).toBe(200);
    const oliver = response.json().find((c: { email: string }) => c.email.startsWith('oliver'));
    expect(oliver.coupons.map((c: { code: string }) => c.code)).toEqual(['SOFA15', 'WELCOME10']);
  });

  it('adds a coupon that the customer can use right away', async () => {
    const created = await send('POST', '/dev/coupons', {
      email: EMILY.toUpperCase(),
      code: 'test5',
      discountPercentage: 5,
      category: null,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ code: 'TEST5', expired: false, redeemedAt: null });

    const response = await quote('TEST5');
    expect(response.statusCode).toBe(200);
    expect(response.json().quote.coupon).toMatchObject({ code: 'TEST5' });
  });

  it('rejects a duplicate code, an unknown email and an invalid percentage', async () => {
    const coupon = { email: EMILY, code: 'DUP', discountPercentage: 10, category: null };
    await send('POST', '/dev/coupons', coupon);

    const duplicate = await send('POST', '/dev/coupons', coupon);
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('coupon_exists');

    const unknown = await send('POST', '/dev/coupons', { ...coupon, email: 'nobody@example.com' });
    expect(unknown.json().error.code).toBe('customer_not_found');

    const invalid = await send('POST', '/dev/coupons', { ...coupon, discountPercentage: 101 });
    expect(invalid.statusCode).toBe(400);
  });

  it('marks a coupon as used, expired or available again', async () => {
    const { id } = (
      await send('POST', '/dev/coupons', {
        email: EMILY,
        code: 'EDGE',
        discountPercentage: 10,
        category: 'furniture',
      })
    ).json();

    await send('PATCH', `/dev/coupons/${id}`, { redeemed: true });
    expect((await quote('EDGE')).json().error.code).toBe('coupon_already_used');

    await send('PATCH', `/dev/coupons/${id}`, { redeemed: false, expired: true });
    expect((await quote('EDGE')).json().error.code).toBe('coupon_expired');

    await send('PATCH', `/dev/coupons/${id}`, { expired: false });
    expect((await quote('EDGE')).statusCode).toBe(200);
  });

  it('rejects an empty coupon change with 400', async () => {
    const { id } = (
      await send('POST', '/dev/coupons', { email: EMILY, code: 'EMPTY', discountPercentage: 10 })
    ).json();

    const response = await send('PATCH', `/dev/coupons/${id}`, {});

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('validation_error');
  });

  it('is not registered unless enabled', async () => {
    const app = await buildApp(
      loadConfig({ LOG_LEVEL: 'silent', DATABASE_URL: inject('databaseUrl') }),
    );
    const response = await app.inject({ method: 'GET', url: '/dev/customers' });
    expect(response.statusCode).toBe(404);
    await app.close();
  });
});
