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

  describe.each([
    ['quote', quoteRequestSchema],
    ['create order', createOrderRequestSchema],
  ])('%s line limit', (_name, schema) => {
    it('accepts 50 input lines', () => {
      const result = schema.safeParse({
        email: 'a@example.com',
        items: Array.from({ length: 50 }, (_, i) => ({ productId: `prod_${i}`, quantity: 1 })),
      });

      expect(result.success).toBe(true);
    });

    it('rejects 51 distinct input lines', () => {
      const result = schema.safeParse({
        email: 'a@example.com',
        items: Array.from({ length: 51 }, (_, i) => ({ productId: `prod_${i}`, quantity: 1 })),
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toContainEqual(
          expect.objectContaining({ code: 'too_big', path: ['items'], maximum: 50 }),
        );
      }
    });

    it('applies the line limit before merging duplicates', () => {
      const result = schema.safeParse({
        email: 'a@example.com',
        items: Array.from({ length: 51 }, () => ({ productId: 'prod_001', quantity: 1 })),
      });

      expect(result.success).toBe(false);
    });
  });
});
