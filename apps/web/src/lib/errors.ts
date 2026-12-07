import { ApiError } from '../api/client';

const MESSAGES: Record<string, string> = {
  customer_not_found: 'We could not find a customer with this email address.',
  coupon_not_found: 'This coupon code is not valid for your account.',
  coupon_expired: 'This coupon has expired.',
  coupon_already_used: 'This coupon has already been used.',
  coupon_exists: 'This customer already has a coupon with this code.',
  coupon_not_applicable: 'This coupon does not apply to any item in your cart.',
  price_unavailable: 'This product is not sold in your currency.',
  insufficient_stock: 'There is not enough stock for this quantity.',
  product_not_found: 'This product is no longer available.',
  invalid_quantity: 'Please enter a quantity between 1 and 100.',
  empty_cart: 'Your cart is empty.',
  order_not_found: 'We could not find this order.',
  order_expired: 'The payment window for this order has closed.',
  payment_not_allowed: 'This order can no longer be paid.',
  refund_not_allowed: 'Only paid orders can be refunded.',
  validation_error: 'Please check the values you entered.',
  network_error: 'Cannot reach the server. Please check your connection.',
};

export function errorMessage(code: string): string {
  return MESSAGES[code] ?? 'Something went wrong. Please try again.';
}

export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : 'unknown_error';
}
