import type { Country, Currency, ProductCategory } from '../domain';

export type PriceList = { gbpMinor?: number; eurMinor?: number };

export type PricingProduct = {
  id: string;
  name: string;
  category: ProductCategory | null;
  priceList: PriceList;
};

export type PricingCoupon = {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: ProductCategory | null;
};

export type QuoteLineInput = { product: PricingProduct; quantity: number };

export type QuoteInput = {
  lines: QuoteLineInput[];
  currency: Currency;
  country: Country;
  coupon?: PricingCoupon | null;
};

export type QuoteLine = {
  productId: string;
  productName: string;
  category: ProductCategory | null;
  unitPriceMinor: number;
  quantity: number;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
};

export type Quote = {
  currency: Currency;
  country: Country;
  vatRateBps: number;
  coupon: Pick<PricingCoupon, 'code' | 'discountPercentage' | 'category'> | null;
  lines: QuoteLine[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
};

export type QuoteError =
  | { code: 'empty_cart' }
  | { code: 'invalid_quantity'; productId: string }
  | { code: 'price_unavailable'; productId: string }
  | { code: 'coupon_expired' }
  | { code: 'coupon_not_applicable' };

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; error: QuoteError };

export type CouponEligibility =
  { eligible: true } | { eligible: false; reason: 'expired' | 'no_matching_items' };
