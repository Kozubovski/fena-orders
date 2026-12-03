import { createOrderRequestSchema, quoteRequestSchema } from '@fena/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorResponseSchema,
  listOrdersQuerySchema,
  orderDetailSchema,
  orderSummarySchema,
  quoteResponseSchema,
} from './schemas';
import { createOrder, getOrder, listOrders, quoteOrder } from './service';

const errorResponses = {
  400: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
  422: errorResponseSchema,
};

export const orderRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/orders/quote',
    {
      schema: {
        tags: ['orders'],
        body: quoteRequestSchema,
        response: { 200: quoteResponseSchema, ...errorResponses },
      },
    },
    async (request) => quoteOrder(app.db, request.body),
  );

  app.post(
    '/orders',
    {
      schema: {
        tags: ['orders'],
        body: createOrderRequestSchema,
        response: { 201: orderDetailSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const order = await createOrder(
        app.db,
        request.body,
        app.config.ORDER_PAYMENT_TIMEOUT_MINUTES,
      );
      return reply.status(201).send(order);
    },
  );

  app.get(
    '/orders',
    {
      schema: {
        tags: ['orders'],
        querystring: listOrdersQuerySchema,
        response: { 200: z.array(orderSummarySchema), 400: errorResponseSchema },
      },
    },
    async (request) => listOrders(app.db, request.query),
  );

  app.get(
    '/orders/:id',
    {
      schema: {
        tags: ['orders'],
        params: z.object({ id: z.uuid() }),
        response: { 200: orderDetailSchema, 400: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request) => getOrder(app.db, request.params.id),
  );
};
