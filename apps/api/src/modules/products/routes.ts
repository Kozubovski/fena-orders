import { PRODUCT_CATEGORIES } from '@fena/shared';
import { products, type Product } from '@fena/db';
import { asc } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortDescription: z.string(),
  category: z.enum(PRODUCT_CATEGORIES).nullable(),
  priceList: z.object({ gbpMinor: z.number().optional(), eurMinor: z.number().optional() }),
  availability: z.enum(['in_stock', 'backorder', 'out_of_stock']),
});

function toProductResponse(product: Product): z.infer<typeof productSchema> {
  const availability =
    product.inStock > 0
      ? 'in_stock'
      : product.allowSellingWhenOutOfStock
        ? 'backorder'
        : 'out_of_stock';
  return {
    id: product.id,
    name: product.name,
    shortDescription: product.shortDescription,
    category: product.category,
    priceList: {
      ...(product.priceGbpMinor !== null && { gbpMinor: product.priceGbpMinor }),
      ...(product.priceEurMinor !== null && { eurMinor: product.priceEurMinor }),
    },
    availability,
  };
}

export const productRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/products',
    { schema: { tags: ['products'], response: { 200: z.array(productSchema) } } },
    async () => {
      const rows = await app.db.select().from(products).orderBy(asc(products.id));
      return rows.map(toProductResponse);
    },
  );
};
