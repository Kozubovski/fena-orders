import { describe, expect, it } from 'vitest';
import {
  calculateQuote,
  checkCouponEligibility,
  divideRoundHalfUp,
  getUnitPriceMinor,
  isAvailableForQuantity,
  type PricingCoupon,
  type PricingProduct,
  type Quote,
  type QuoteInput,
} from '../src';

const sofa: PricingProduct = {
  id: 'prod_sofa',
  name: 'Oslo 3-Seater Sofa',
  category: 'furniture',
  priceList: { gbpMinor: 89900, eurMinor: 104900 },
};
const headphones: PricingProduct = {
  id: 'prod_headphones',
  name: 'Noise-Cancelling Headphones',
  category: 'electronics',
  priceList: { gbpMinor: 27900, eurMinor: 32900 },
};
const giftWrap: PricingProduct = {
  id: 'prod_gift_wrap',
  name: 'Gift Wrapping',
  category: null,
  priceList: { gbpMinor: 500, eurMinor: 600 },
};
const ukOnlyBookshelf: PricingProduct = {
  id: 'prod_bookshelf',
  name: 'Walnut Bookshelf',
  category: 'furniture',
  priceList: { gbpMinor: 15900 },
};

const coupon = (overrides: Partial<PricingCoupon> = {}): PricingCoupon => ({
  code: 'TEST',
  expired: false,
  discountPercentage: 10,
  category: null,
  ...overrides,
});

function quoteOf(input: QuoteInput): Quote {
  const result = calculateQuote(input);
  if (!result.ok) {
    throw new Error(`expected a quote, got ${result.error.code}`);
  }
  return result.quote;
}

describe('calculateQuote', () => {
  it('applies 20% GB VAT to multiple quantities without a coupon', () => {
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      lines: [
        { product: sofa, quantity: 1 },
        { product: headphones, quantity: 2 },
      ],
    });

    expect(quote.vatRateBps).toBe(2000);
    expect(quote.coupon).toBeNull();
    expect(quote.lines).toEqual([
      expect.objectContaining({
        productId: 'prod_sofa',
        unitPriceMinor: 89900,
        quantity: 1,
        subtotalMinor: 89900,
        discountMinor: 0,
        vatMinor: 17980,
        totalMinor: 107880,
      }),
      expect.objectContaining({
        productId: 'prod_headphones',
        unitPriceMinor: 27900,
        quantity: 2,
        subtotalMinor: 55800,
        discountMinor: 0,
        vatMinor: 11160,
        totalMinor: 66960,
      }),
    ]);
    expect(quote).toMatchObject({
      subtotalMinor: 145700,
      discountMinor: 0,
      vatMinor: 29140,
      totalMinor: 174840,
    });
  });

  it('applies 23% IE VAT to EUR prices', () => {
    const quote = quoteOf({
      currency: 'EUR',
      country: 'IE',
      lines: [{ product: sofa, quantity: 1 }],
    });

    expect(quote).toMatchObject({
      currency: 'EUR',
      vatRateBps: 2300,
      subtotalMinor: 104900,
      vatMinor: 24127,
      totalMinor: 129027,
    });
  });

  it('uses GB VAT with EUR prices for GB delivery paid in EUR', () => {
    const quote = quoteOf({
      currency: 'EUR',
      country: 'GB',
      lines: [{ product: headphones, quantity: 1 }],
    });

    expect(quote).toMatchObject({
      currency: 'EUR',
      country: 'GB',
      vatRateBps: 2000,
      subtotalMinor: 32900,
      vatMinor: 6580,
      totalMinor: 39480,
    });
  });

  it('discounts every line with a whole-order coupon', () => {
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ code: 'WELCOME10', discountPercentage: 10 }),
      lines: [
        { product: sofa, quantity: 1 },
        { product: headphones, quantity: 1 },
      ],
    });

    expect(quote.lines.map((line) => line.discountMinor)).toEqual([8990, 2790]);
    expect(quote.lines.map((line) => line.vatMinor)).toEqual([16182, 5022]);
    expect(quote.coupon).toEqual({ code: 'WELCOME10', discountPercentage: 10, category: null });
    expect(quote.discountMinor).toBe(11780);
  });

  it('discounts only matching lines with a category coupon', () => {
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ discountPercentage: 15, category: 'furniture' }),
      lines: [
        { product: sofa, quantity: 1 },
        { product: headphones, quantity: 1 },
        { product: giftWrap, quantity: 1 },
      ],
    });

    expect(quote.lines.map((line) => line.discountMinor)).toEqual([13485, 0, 0]);
  });

  it('never applies a category coupon to a product without a category', () => {
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ discountPercentage: 20, category: 'electronics' }),
      lines: [
        { product: giftWrap, quantity: 3 },
        { product: headphones, quantity: 1 },
      ],
    });

    expect(quote.lines.map((line) => line.discountMinor)).toEqual([0, 5580]);
  });

  it('rejects an expired coupon', () => {
    const result = calculateQuote({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ expired: true }),
      lines: [{ product: sofa, quantity: 1 }],
    });

    expect(result).toEqual({ ok: false, error: { code: 'coupon_expired' } });
  });

  it('rejects a category coupon when no line matches', () => {
    const result = calculateQuote({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ category: 'electronics' }),
      lines: [{ product: sofa, quantity: 1 }],
    });

    expect(result).toEqual({ ok: false, error: { code: 'coupon_not_applicable' } });
  });

  it('rounds the discount half up (1999 x 15% = 299.85 -> 300)', () => {
    const product: PricingProduct = { ...headphones, priceList: { gbpMinor: 1999 } };
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      coupon: coupon({ discountPercentage: 15 }),
      lines: [{ product, quantity: 1 }],
    });

    expect(quote.lines[0]).toMatchObject({ discountMinor: 300, vatMinor: 340, totalMinor: 2039 });
  });

  it('rounds VAT half up on an exact .5 (150 x 23% = 34.5 -> 35)', () => {
    const product: PricingProduct = { ...headphones, priceList: { eurMinor: 150 } };
    const quote = quoteOf({
      currency: 'EUR',
      country: 'IE',
      lines: [{ product, quantity: 1 }],
    });

    expect(quote.lines[0]).toMatchObject({ vatMinor: 35, totalMinor: 185 });
  });

  it('rejects a product without a price in the order currency', () => {
    const result = calculateQuote({
      currency: 'EUR',
      country: 'IE',
      lines: [
        { product: sofa, quantity: 1 },
        { product: ukOnlyBookshelf, quantity: 1 },
      ],
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'price_unavailable', productId: 'prod_bookshelf' },
    });
  });

  it('rejects an empty cart', () => {
    expect(calculateQuote({ currency: 'GBP', country: 'GB', lines: [] })).toEqual({
      ok: false,
      error: { code: 'empty_cart' },
    });
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects quantity %s', (quantity) => {
    const result = calculateQuote({
      currency: 'GBP',
      country: 'GB',
      lines: [{ product: sofa, quantity }],
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'invalid_quantity', productId: 'prod_sofa' },
    });
  });

  it('merges duplicate product lines', () => {
    const quote = quoteOf({
      currency: 'GBP',
      country: 'GB',
      lines: [
        { product: headphones, quantity: 1 },
        { product: sofa, quantity: 1 },
        { product: headphones, quantity: 2 },
      ],
    });

    expect(quote.lines.map((line) => [line.productId, line.quantity])).toEqual([
      ['prod_headphones', 3],
      ['prod_sofa', 1],
    ]);
  });

  it('returns order totals equal to the sum of line values', () => {
    const quote = quoteOf({
      currency: 'EUR',
      country: 'IE',
      coupon: coupon({ discountPercentage: 15 }),
      lines: [
        { product: sofa, quantity: 3 },
        { product: headphones, quantity: 7 },
        { product: giftWrap, quantity: 2 },
      ],
    });
    const sum = (key: 'subtotalMinor' | 'discountMinor' | 'vatMinor' | 'totalMinor') =>
      quote.lines.reduce((total, line) => total + line[key], 0);

    expect(quote.subtotalMinor).toBe(sum('subtotalMinor'));
    expect(quote.discountMinor).toBe(sum('discountMinor'));
    expect(quote.vatMinor).toBe(sum('vatMinor'));
    expect(quote.totalMinor).toBe(sum('totalMinor'));
    expect(quote.totalMinor).toBe(quote.subtotalMinor - quote.discountMinor + quote.vatMinor);
  });
});

describe('checkCouponEligibility', () => {
  it('is eligible when a line matches the coupon category', () => {
    expect(
      checkCouponEligibility(coupon({ category: 'furniture' }), [{ product: sofa, quantity: 1 }]),
    ).toEqual({ eligible: true });
  });

  it('reports expiry before category matching', () => {
    expect(
      checkCouponEligibility(coupon({ expired: true, category: 'electronics' }), [
        { product: sofa, quantity: 1 },
      ]),
    ).toEqual({ eligible: false, reason: 'expired' });
  });
});

describe('getUnitPriceMinor', () => {
  it('returns the price for the currency or null', () => {
    expect(getUnitPriceMinor(ukOnlyBookshelf, 'GBP')).toBe(15900);
    expect(getUnitPriceMinor(ukOnlyBookshelf, 'EUR')).toBeNull();
  });
});

describe('isAvailableForQuantity', () => {
  it('allows quantities covered by stock', () => {
    expect(isAvailableForQuantity({ inStock: 5, allowSellingWhenOutOfStock: false }, 5)).toBe(true);
  });

  it('rejects quantities above stock', () => {
    expect(isAvailableForQuantity({ inStock: 1, allowSellingWhenOutOfStock: false }, 2)).toBe(
      false,
    );
  });

  it('allows any quantity when backorders are allowed', () => {
    expect(isAvailableForQuantity({ inStock: 0, allowSellingWhenOutOfStock: true }, 10)).toBe(true);
  });
});

describe('divideRoundHalfUp', () => {
  it.each([
    [0, 7, 0],
    [24, 10, 2],
    [25, 10, 3],
    [35, 10, 4],
    [29985, 100, 300],
  ])('%i / %i -> %i', (numerator, denominator, expected) => {
    expect(divideRoundHalfUp(numerator, denominator)).toBe(expected);
  });
});
