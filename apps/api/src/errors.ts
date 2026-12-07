import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

export type ErrorCode =
  | 'validation_error'
  | 'customer_not_found'
  | 'order_not_found'
  | 'product_not_found'
  | 'insufficient_stock'
  | 'coupon_already_used'
  | 'coupon_exists'
  | 'coupon_not_found'
  | 'coupon_expired'
  | 'coupon_not_applicable'
  | 'price_unavailable'
  | 'invalid_quantity'
  | 'empty_cart'
  | 'order_expired'
  | 'payment_not_allowed'
  | 'refund_not_allowed';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  validation_error: 400,
  customer_not_found: 404,
  order_not_found: 404,
  product_not_found: 422,
  insufficient_stock: 409,
  coupon_already_used: 409,
  coupon_exists: 409,
  coupon_not_found: 422,
  coupon_expired: 422,
  coupon_not_applicable: 422,
  price_unavailable: 422,
  invalid_quantity: 422,
  empty_cart: 422,
  order_expired: 409,
  payment_not_allowed: 409,
  refund_not_allowed: 409,
};

export class AppError extends Error {
  readonly statusCode: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = STATUS_BY_CODE[code];
  }
}

export type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

export function registerErrorHandling(app: FastifyInstance) {
  app.setErrorHandler<FastifyError | AppError>((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details },
      } satisfies ErrorBody);
    }

    if (hasZodFastifySchemaValidationErrors(error) || error.validation) {
      return reply.status(400).send({
        error: { code: 'validation_error', message: error.message, details: error.validation },
      } satisfies ErrorBody);
    }

    if (error.statusCode && error.statusCode < 500) {
      return reply.status(error.statusCode).send({
        error: { code: 'bad_request', message: error.message },
      } satisfies ErrorBody);
    }

    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send({
      error: { code: 'internal_error', message: 'Internal server error' },
    } satisfies ErrorBody);
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({
      error: {
        code: 'route_not_found',
        message: `Route ${request.method} ${request.url} not found`,
      },
    } satisfies ErrorBody),
  );
}
