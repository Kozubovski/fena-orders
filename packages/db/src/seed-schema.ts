import { z } from 'zod';

const minorAmount = z.number().int().nonnegative();
const category = z.enum(['furniture', 'electronics']).nullable();

export const sourceCouponSchema = z.object({
  code: z.string().min(1),
  expired: z.boolean(),
  discountPercentage: z.number().int().min(1).max(100),
  category,
});

export const sourceCustomerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.email(),
  deliveryCountry: z.enum(['GB', 'IE']),
  orderCurrency: z.enum(['GBP', 'EUR']),
  completedOrdersCount: z.number().int().nonnegative(),
  abandonedOrdersCount: z.number().int().nonnegative(),
  discountCoupons: z.array(sourceCouponSchema),
});

export const sourceProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  shortDescription: z.string(),
  inStock: z.number().int().nonnegative(),
  allowSellingWhenOutOfStock: z.boolean(),
  category,
  priceList: z
    .object({ gbpMinor: minorAmount.optional(), eurMinor: minorAmount.optional() })
    .refine((p) => p.gbpMinor !== undefined || p.eurMinor !== undefined, {
      message: 'priceList needs at least one price',
    }),
});

export const sourceCustomersSchema = z.array(sourceCustomerSchema);
export const sourceProductsSchema = z.array(sourceProductSchema);

export type SourceCustomer = z.infer<typeof sourceCustomerSchema>;
export type SourceProduct = z.infer<typeof sourceProductSchema>;
