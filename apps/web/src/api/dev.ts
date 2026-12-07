import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './client';
import type { DevCoupon, DevCouponChange, DevCustomer, NewDevCoupon } from './types';

// Imported only by the dev-only test tools page, so production builds leave it out.
export function useDevCustomers() {
  return useQuery({
    queryKey: ['dev', 'customers'],
    queryFn: () => request<DevCustomer[]>('/dev/customers'),
    retry: false,
  });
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
  return useDevMutation((body: NewDevCoupon) =>
    request<DevCoupon>('/dev/coupons', { method: 'POST', body }),
  );
}

export function useUpdateDevCoupon() {
  return useDevMutation(({ id, change }: { id: string; change: DevCouponChange }) =>
    request<DevCoupon>(`/dev/coupons/${id}`, { method: 'PATCH', body: change }),
  );
}
