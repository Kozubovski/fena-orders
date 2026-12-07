import type { OrderDetail, Product, QuoteResponse } from '../src/api/types';

export const products: Product[] = [
  {
    id: 'prod_001',
    name: 'Oslo 3-Seater Sofa',
    shortDescription: 'A sofa',
    category: 'furniture',
    priceList: { gbpMinor: 89900, eurMinor: 104900 },
    availability: 'in_stock',
  },
  {
    id: 'prod_010',
    name: 'USB-C Charging Cable',
    shortDescription: 'A cable',
    category: 'electronics',
    priceList: { gbpMinor: 1200, eurMinor: 1400 },
    availability: 'in_stock',
  },
];

export const quoteResponse: QuoteResponse = {
  customer: { name: 'Aoife Murphy', currency: 'EUR', deliveryCountry: 'IE' },
  quote: {
    currency: 'EUR',
    country: 'IE',
    vatRateBps: 2300,
    coupon: { code: 'WELCOME10', discountPercentage: 10, category: null },
    lines: [
      {
        productId: 'prod_001',
        productName: 'Oslo 3-Seater Sofa',
        category: 'furniture',
        unitPriceMinor: 104900,
        quantity: 1,
        subtotalMinor: 104900,
        discountMinor: 10490,
        vatMinor: 21714,
        totalMinor: 116124,
      },
    ],
    subtotalMinor: 104900,
    discountMinor: 10490,
    vatMinor: 21714,
    totalMinor: 116124,
  },
};

export const paidOrder: OrderDetail = {
  id: '3b2f7c1e-8a4d-4f6b-9c1a-2d5e7f9a0b1c',
  customer: { id: 'cust_002', name: 'Aoife Murphy' },
  email: 'aoife.murphy@example.ie',
  currency: 'EUR',
  deliveryCountry: 'IE',
  vatRateBps: 2300,
  coupon: { code: 'WELCOME10', discountPercentage: 10 },
  subtotalMinor: 104900,
  discountMinor: 10490,
  vatMinor: 21714,
  totalMinor: 116124,
  status: 'confirmed',
  paymentStatus: 'paid',
  emailStatus: 'sent',
  refundEmailStatus: 'not_required',
  createdAt: '2026-12-06T12:00:00Z',
  updatedAt: '2026-12-06T12:01:00Z',
  expiresAt: '2026-12-06T12:10:00Z',
  paidAt: '2026-12-06T12:01:00Z',
  refundedAt: null,
  items: [],
  paymentAttempts: [],
};
