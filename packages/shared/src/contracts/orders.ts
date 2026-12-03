import { z } from 'zod';

export const orderItemInputSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(100),
});

export const quoteRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  items: z.array(orderItemInputSchema).min(1),
  couponCode: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((code) => code || undefined),
});

export const createOrderRequestSchema = quoteRequestSchema;

export type OrderItemInput = z.infer<typeof orderItemInputSchema>;
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;
export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;
