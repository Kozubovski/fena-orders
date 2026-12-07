import type { PaymentOutcome, QuoteRequest } from '@fena/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from './client';
import type { DevCouponChange, OrderDetail } from './types';

export function useProducts() {
  return useQuery({ queryKey: ['products'], queryFn: api.products });
}

export function useQuote(request: QuoteRequest | null) {
  return useQuery({
    queryKey: ['quote', request],
    queryFn: () => api.quote(request!),
    enabled: request !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useOrders(email?: string) {
  return useInfiniteQuery({
    queryKey: ['orders', email ?? ''],
    queryFn: ({ pageParam }) => api.orders(email, pageParam ?? undefined),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

function isSettling(order: OrderDetail) {
  return (
    order.paymentStatus === 'pending' ||
    order.paymentStatus === 'refund_pending' ||
    order.emailStatus === 'pending' ||
    order.refundEmailStatus === 'pending'
  );
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api.order(id),
    retry: false,
    refetchInterval: (query) => {
      const order = query.state.data;
      return order && isSettling(order) ? 2000 : false;
    },
  });
}

export function usePayOrder(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (outcome: PaymentOutcome) => api.pay(id, outcome),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useRefundOrder(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.refund(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useDevCustomers() {
  return useQuery({ queryKey: ['dev', 'customers'], queryFn: api.devCustomers, retry: false });
}

function useDevMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dev'] });
      queryClient.invalidateQueries({ queryKey: ['quote'] });
    },
  });
}

export function useAddDevCoupon() {
  return useDevMutation(api.addDevCoupon);
}

export function useUpdateDevCoupon() {
  return useDevMutation(({ id, change }: { id: string; change: DevCouponChange }) =>
    api.updateDevCoupon(id, change),
  );
}
