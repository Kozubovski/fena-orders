import { z } from 'zod';

export const MAX_LINE_QUANTITY = 100;

export const orderItemInputSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});

// Duplicate lines are merged later, so the limit applies to the total per product.
const itemsSchema = z
  .array(orderItemInputSchema)
  .min(1)
  .max(50)
  .superRefine((items, ctx) => {
    const totals = new Map<string, number>();
    for (const item of items) {
      totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.quantity);
    }
    for (const [productId, quantity] of totals) {
      if (quantity > MAX_LINE_QUANTITY) {
        ctx.addIssue({
          code: 'custom',
          message: `Total quantity for ${productId} must be at most ${MAX_LINE_QUANTITY}`,
        });
      }
    }
  });

export const quoteRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  items: itemsSchema,
  couponCode: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((code) => code || undefined),
});

export const createOrderRequestSchema = quoteRequestSchema;

export const PAYMENT_OUTCOMES = ['success', 'failure'] as const;

export const paymentRequestSchema = z.object({
  outcome: z.enum(PAYMENT_OUTCOMES),
});

export type OrderItemInput = z.infer<typeof orderItemInputSchema>;
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;
export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;
export type PaymentOutcome = (typeof PAYMENT_OUTCOMES)[number];
export type PaymentRequest = z.infer<typeof paymentRequestSchema>;
