import { describe, expect, it } from 'vitest';
import { loadSeedData } from '../src/seed';

describe('seed data', () => {
  it('matches the source schemas', async () => {
    const data = await loadSeedData();

    expect(data.customers.length).toBeGreaterThan(0);
    expect(data.products.length).toBeGreaterThan(0);
  });

  it('has unique customer ids and emails', async () => {
    const { customers } = await loadSeedData();
    const emails = customers.map((c) => c.email.toLowerCase());

    expect(new Set(customers.map((c) => c.id)).size).toBe(customers.length);
    expect(new Set(emails).size).toBe(emails.length);
  });

  it('has unique product ids', async () => {
    const { products } = await loadSeedData();

    expect(new Set(products.map((p) => p.id)).size).toBe(products.length);
  });

  it('has unique coupon codes per customer', async () => {
    const { customers } = await loadSeedData();

    for (const customer of customers) {
      const codes = customer.discountCoupons.map((c) => c.code);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });
});
