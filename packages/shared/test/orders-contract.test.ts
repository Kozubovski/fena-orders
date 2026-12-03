import { describe, expect, it } from 'vitest';
import { createOrderRequestSchema, quoteRequestSchema } from '../src';

describe('order request contract', () => {
  it('normalises email and coupon code', () => {
    const parsed = createOrderRequestSchema.parse({
      email: '  Oliver.Bennett@Example.co.uk ',
      items: [{ productId: 'prod_001', quantity: 2 }],
      couponCode: ' welcome10 ',
    });

    expect(parsed).toEqual({
      email: 'oliver.bennett@example.co.uk',
      items: [{ productId: 'prod_001', quantity: 2 }],
      couponCode: 'WELCOME10',
    });
  });

  it('treats a blank coupon code as no coupon', () => {
    const parsed = quoteRequestSchema.parse({
      email: 'a@example.com',
      items: [{ productId: 'prod_001', quantity: 1 }],
      couponCode: '   ',
    });

    expect(parsed.couponCode).toBeUndefined();
  });

  it('rejects an invalid email', () => {
    const result = quoteRequestSchema.safeParse({
      email: 'not-an-email',
      items: [{ productId: 'prod_001', quantity: 1 }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects quantity 0', () => {
    const result = quoteRequestSchema.safeParse({
      email: 'a@example.com',
      items: [{ productId: 'prod_001', quantity: 0 }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects empty items', () => {
    const result = quoteRequestSchema.safeParse({ email: 'a@example.com', items: [] });

    expect(result.success).toBe(false);
  });
});
