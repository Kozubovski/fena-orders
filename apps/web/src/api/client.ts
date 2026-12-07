import type { PaymentOutcome, QuoteRequest } from '@fena/shared';
import type {
  DevCoupon,
  DevCouponChange,
  DevCustomer,
  NewDevCoupon,
  OrderDetail,
  OrderList,
  PaymentResponse,
  Product,
  QuoteResponse,
} from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Network error');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'unknown_error',
      error?.message ?? response.statusText,
      error?.details,
    );
  }
  return data as T;
}

export const api = {
  products: () => request<Product[]>('/products'),
  quote: (body: QuoteRequest) => request<QuoteResponse>('/orders/quote', { method: 'POST', body }),
  createOrder: (body: QuoteRequest) => request<OrderDetail>('/orders', { method: 'POST', body }),
  orders: (email?: string, cursor?: string) => {
    const params = new URLSearchParams();
    if (email) params.set('email', email);
    if (cursor) params.set('cursor', cursor);
    const query = params.toString();
    return request<OrderList>(query ? `/orders?${query}` : '/orders');
  },
  order: (id: string) => request<OrderDetail>(`/orders/${id}`),
  pay: (id: string, outcome: PaymentOutcome) =>
    request<PaymentResponse>(`/orders/${id}/payments`, { method: 'POST', body: { outcome } }),
  refund: (id: string) =>
    request<{ order: OrderDetail }>(`/orders/${id}/refund`, { method: 'POST' }),
  devCustomers: () => request<DevCustomer[]>('/dev/customers'),
  addDevCoupon: (body: NewDevCoupon) =>
    request<DevCoupon>('/dev/coupons', { method: 'POST', body }),
  updateDevCoupon: (id: string, body: DevCouponChange) =>
    request<DevCoupon>(`/dev/coupons/${id}`, { method: 'PATCH', body }),
};
