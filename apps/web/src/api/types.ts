import type { Country, Currency, ProductCategory, Quote } from '@fena/shared';

export type Availability = 'in_stock' | 'backorder' | 'out_of_stock';

export type Product = {
  id: string;
  name: string;
  shortDescription: string;
  category: ProductCategory | null;
  priceList: { gbpMinor?: number; eurMinor?: number };
  availability: Availability;
};

export type QuoteResponse = {
  customer: { name: string; currency: Currency; deliveryCountry: Country };
  quote: Quote;
};

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'refunded';
export type PaymentStatus = 'pending' | 'paid' | 'expired' | 'refund_pending' | 'refunded';
export type EmailStatus = 'not_required' | 'pending' | 'sent' | 'failed';

export type OrderSummary = {
  id: string;
  email: string;
  currency: Currency;
  totalMinor: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  emailStatus: EmailStatus;
  refundEmailStatus: EmailStatus;
  itemCount: number;
  createdAt: string;
  expiresAt: string;
};

export type OrderList = { orders: OrderSummary[]; nextCursor: string | null };

export type OrderItem = {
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

export type PaymentAttempt = {
  id: string;
  outcome: 'succeeded' | 'failed';
  failureReason: string | null;
  createdAt: string;
};

export type OrderDetail = {
  id: string;
  customer: { id: string; name: string };
  email: string;
  currency: Currency;
  deliveryCountry: Country;
  vatRateBps: number;
  coupon: { code: string; discountPercentage: number } | null;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  emailStatus: EmailStatus;
  refundEmailStatus: EmailStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  items: OrderItem[];
  paymentAttempts: PaymentAttempt[];
};

export type PaymentResponse = {
  order: OrderDetail;
  attempt: { outcome: 'success' | 'failure'; failureReason: string | null };
};

export type DevCoupon = {
  id: string;
  code: string;
  discountPercentage: number;
  category: ProductCategory | null;
  expired: boolean;
  redeemedAt: string | null;
};

export type DevCustomer = {
  id: string;
  name: string;
  email: string;
  deliveryCountry: string;
  orderCurrency: string;
  coupons: DevCoupon[];
};

export type NewDevCoupon = {
  email: string;
  code: string;
  discountPercentage: number;
  category: ProductCategory | null;
  expired: boolean;
};

export type DevCouponChange = { expired?: boolean; redeemed?: boolean };
