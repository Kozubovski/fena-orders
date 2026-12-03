import type { Country, Currency } from '../domain';
import { divideRoundHalfUp } from './rounding';
import type {
  CouponEligibility,
  PricingCoupon,
  PricingProduct,
  QuoteInput,
  QuoteLine,
  QuoteLineInput,
  QuoteResult,
} from './types';

export const VAT_RATES_BPS: Record<Country, number> = { GB: 2000, IE: 2300 };

export function getUnitPriceMinor(product: PricingProduct, currency: Currency): number | null {
  const price = currency === 'GBP' ? product.priceList.gbpMinor : product.priceList.eurMinor;
  return price ?? null;
}

export function isAvailableForQuantity(
  product: { inStock: number; allowSellingWhenOutOfStock: boolean },
  quantity: number,
): boolean {
  return product.allowSellingWhenOutOfStock || product.inStock >= quantity;
}

function couponAppliesTo(coupon: PricingCoupon, product: PricingProduct): boolean {
  return coupon.category === null || coupon.category === product.category;
}

export function checkCouponEligibility(
  coupon: PricingCoupon,
  lines: QuoteLineInput[],
): CouponEligibility {
  if (coupon.expired) {
    return { eligible: false, reason: 'expired' };
  }
  if (!lines.some((line) => couponAppliesTo(coupon, line.product))) {
    return { eligible: false, reason: 'no_matching_items' };
  }
  return { eligible: true };
}

function mergeLines(lines: QuoteLineInput[]): QuoteLineInput[] {
  const merged = new Map<string, QuoteLineInput>();
  for (const line of lines) {
    const existing = merged.get(line.product.id);
    merged.set(
      line.product.id,
      existing ? { ...existing, quantity: existing.quantity + line.quantity } : { ...line },
    );
  }
  return [...merged.values()];
}

export function calculateQuote({ lines, currency, country, coupon }: QuoteInput): QuoteResult {
  if (lines.length === 0) {
    return { ok: false, error: { code: 'empty_cart' } };
  }

  const invalid = lines.find((line) => !Number.isSafeInteger(line.quantity) || line.quantity <= 0);
  if (invalid) {
    return { ok: false, error: { code: 'invalid_quantity', productId: invalid.product.id } };
  }

  const merged = mergeLines(lines);
  const priced: { line: QuoteLineInput; unitPriceMinor: number }[] = [];
  for (const line of merged) {
    const unitPriceMinor = getUnitPriceMinor(line.product, currency);
    if (unitPriceMinor === null) {
      return { ok: false, error: { code: 'price_unavailable', productId: line.product.id } };
    }
    priced.push({ line, unitPriceMinor });
  }

  if (coupon) {
    const eligibility = checkCouponEligibility(coupon, merged);
    if (!eligibility.eligible) {
      const code = eligibility.reason === 'expired' ? 'coupon_expired' : 'coupon_not_applicable';
      return { ok: false, error: { code } };
    }
  }

  const vatRateBps = VAT_RATES_BPS[country];
  const quoteLines: QuoteLine[] = priced.map(({ line, unitPriceMinor }) => {
    const subtotalMinor = unitPriceMinor * line.quantity;
    const discountMinor =
      coupon && couponAppliesTo(coupon, line.product)
        ? divideRoundHalfUp(subtotalMinor * coupon.discountPercentage, 100)
        : 0;
    const vatMinor = divideRoundHalfUp((subtotalMinor - discountMinor) * vatRateBps, 10_000);
    return {
      productId: line.product.id,
      productName: line.product.name,
      category: line.product.category,
      unitPriceMinor,
      quantity: line.quantity,
      subtotalMinor,
      discountMinor,
      vatMinor,
      totalMinor: subtotalMinor - discountMinor + vatMinor,
    };
  });

  const sum = (pick: (line: QuoteLine) => number) =>
    quoteLines.reduce((total, line) => total + pick(line), 0);

  return {
    ok: true,
    quote: {
      currency,
      country,
      vatRateBps,
      coupon: coupon
        ? {
            code: coupon.code,
            discountPercentage: coupon.discountPercentage,
            category: coupon.category,
          }
        : null,
      lines: quoteLines,
      subtotalMinor: sum((line) => line.subtotalMinor),
      discountMinor: sum((line) => line.discountMinor),
      vatMinor: sum((line) => line.vatMinor),
      totalMinor: sum((line) => line.totalMinor),
    },
  };
}
