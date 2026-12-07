import { PRODUCT_CATEGORIES } from '@fena/shared';
import { customers, discountCoupons, type DiscountCoupon } from '@fena/db';
import { asc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors';

const couponSchema = z.object({
  id: z.string(),
  code: z.string(),
  discountPercentage: z.number(),
  category: z.enum(PRODUCT_CATEGORIES).nullable(),
  expired: z.boolean(),
  redeemedAt: z.string().nullable(),
});

const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  deliveryCountry: z.string(),
  orderCurrency: z.string(),
  coupons: z.array(couponSchema),
});

const createCouponSchema = z.object({
  email: z.string().trim().min(1),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,32}$/),
  discountPercentage: z.number().int().min(1).max(100),
  category: z.enum(PRODUCT_CATEGORIES).nullable(),
  expired: z.boolean().default(false),
});

const updateCouponSchema = z
  .object({
    expired: z.boolean().optional(),
    redeemed: z.boolean().optional(),
  })
  .refine((change) => change.expired !== undefined || change.redeemed !== undefined, {
    message: 'Provide expired or redeemed',
  });

function toCouponResponse(coupon: DiscountCoupon): z.infer<typeof couponSchema> {
  return {
    id: coupon.id,
    code: coupon.code,
    discountPercentage: coupon.discountPercentage,
    category: coupon.category,
    expired: coupon.expired,
    redeemedAt: coupon.redeemedAt?.toISOString() ?? null,
  };
}

export const devRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['dev tools'];

  app.get(
    '/dev/customers',
    { schema: { tags, response: { 200: z.array(customerSchema) } } },
    async () => {
      const [customerRows, couponRows] = await Promise.all([
        app.db.select().from(customers).orderBy(asc(customers.name)),
        app.db.select().from(discountCoupons).orderBy(asc(discountCoupons.code)),
      ]);
      return customerRows.map((customer) => ({
        id: customer.id,
        name: customer.name,
        email: customer.email,
        deliveryCountry: customer.deliveryCountry,
        orderCurrency: customer.orderCurrency,
        coupons: couponRows
          .filter((coupon) => coupon.customerId === customer.id)
          .map(toCouponResponse),
      }));
    },
  );

  app.post(
    '/dev/coupons',
    { schema: { tags, body: createCouponSchema, response: { 201: couponSchema } } },
    async (request, reply) => {
      const { email, ...coupon } = request.body;
      const [customer] = await app.db
        .select({ id: customers.id })
        .from(customers)
        .where(eq(sql`lower(${customers.email})`, email.toLowerCase()));
      if (!customer) {
        throw new AppError('customer_not_found', 'Customer not found');
      }
      const [created] = await app.db
        .insert(discountCoupons)
        .values({ customerId: customer.id, ...coupon })
        .onConflictDoNothing()
        .returning();
      if (!created) {
        throw new AppError('coupon_exists', 'This customer already has a coupon with this code');
      }
      return reply.status(201).send(toCouponResponse(created));
    },
  );

  app.patch(
    '/dev/coupons/:id',
    {
      schema: {
        tags,
        params: z.object({ id: z.uuid() }),
        body: updateCouponSchema,
        response: { 200: couponSchema },
      },
    },
    async (request) => {
      const { expired, redeemed } = request.body;
      const [updated] = await app.db
        .update(discountCoupons)
        .set({
          ...(expired !== undefined && { expired }),
          ...(redeemed !== undefined && { redeemedAt: redeemed ? new Date() : null }),
        })
        .where(eq(discountCoupons.id, request.params.id))
        .returning();
      if (!updated) {
        throw new AppError('coupon_not_found', 'Coupon not found');
      }
      return toCouponResponse(updated);
    },
  );
};
