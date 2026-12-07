import { PRODUCT_CATEGORIES, SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from '@fena/shared';
import { z } from 'zod';

const category = z.enum(PRODUCT_CATEGORIES).nullable();
const currency = z.enum(SUPPORTED_CURRENCIES);
const country = z.enum(SUPPORTED_COUNTRIES);
const timestamp = z.iso.datetime();

export const quoteResponseSchema = z.object({
  customer: z.object({ name: z.string(), currency, deliveryCountry: country }),
  quote: z.object({
    currency,
    country,
    vatRateBps: z.number(),
    coupon: z.object({ code: z.string(), discountPercentage: z.number(), category }).nullable(),
    lines: z.array(
      z.object({
        productId: z.string(),
        productName: z.string(),
        category,
        unitPriceMinor: z.number(),
        quantity: z.number(),
        subtotalMinor: z.number(),
        discountMinor: z.number(),
        vatMinor: z.number(),
        totalMinor: z.number(),
      }),
    ),
    subtotalMinor: z.number(),
    discountMinor: z.number(),
    vatMinor: z.number(),
    totalMinor: z.number(),
  }),
});

const orderStatus = z.enum(['pending', 'confirmed', 'cancelled', 'refunded']);
const paymentStatus = z.enum(['pending', 'paid', 'expired', 'refund_pending', 'refunded']);
const emailStatus = z.enum(['not_required', 'pending', 'sent', 'failed']);

export const orderSummarySchema = z.object({
  id: z.uuid(),
  email: z.string(),
  currency,
  totalMinor: z.number(),
  status: orderStatus,
  paymentStatus,
  emailStatus,
  refundEmailStatus: emailStatus,
  itemCount: z.number(),
  createdAt: timestamp,
  expiresAt: timestamp,
});

export const orderDetailSchema = z.object({
  id: z.uuid(),
  customer: z.object({ id: z.string(), name: z.string() }),
  email: z.string(),
  currency,
  deliveryCountry: country,
  vatRateBps: z.number(),
  coupon: z.object({ code: z.string(), discountPercentage: z.number() }).nullable(),
  subtotalMinor: z.number(),
  discountMinor: z.number(),
  vatMinor: z.number(),
  totalMinor: z.number(),
  status: orderStatus,
  paymentStatus,
  emailStatus,
  refundEmailStatus: emailStatus,
  createdAt: timestamp,
  updatedAt: timestamp,
  expiresAt: timestamp,
  paidAt: timestamp.nullable(),
  refundedAt: timestamp.nullable(),
  items: z.array(
    z.object({
      productId: z.string(),
      productName: z.string(),
      category,
      unitPriceMinor: z.number(),
      quantity: z.number(),
      subtotalMinor: z.number(),
      discountMinor: z.number(),
      vatMinor: z.number(),
      totalMinor: z.number(),
    }),
  ),
  paymentAttempts: z.array(
    z.object({
      id: z.uuid(),
      outcome: z.enum(['succeeded', 'failed']),
      failureReason: z.string().nullable(),
      createdAt: timestamp,
    }),
  ),
});

export const paymentResponseSchema = z.object({
  order: orderDetailSchema,
  attempt: z.object({
    outcome: z.enum(['success', 'failure']),
    failureReason: z.string().nullable(),
  }),
});

export const listOrdersQuerySchema = z.object({
  email: z.string().trim().toLowerCase().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.uuid().optional(),
});

export const orderListSchema = z.object({
  orders: z.array(orderSummarySchema),
  nextCursor: z.uuid().nullable(),
});

export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});

export type QuoteResponse = z.infer<typeof quoteResponseSchema>;
export type OrderSummary = z.infer<typeof orderSummarySchema>;
export type OrderList = z.infer<typeof orderListSchema>;
export type OrderDetail = z.infer<typeof orderDetailSchema>;
export type PaymentResponse = z.infer<typeof paymentResponseSchema>;
