import type { OrderDetail } from '../api/types';

export type OrderActions = { canPay: boolean; canSimulateFailure: boolean; canRefund: boolean };

export function getAvailableActions(
  order: Pick<OrderDetail, 'paymentStatus' | 'expiresAt'>,
  now: number,
): OrderActions {
  const payable = order.paymentStatus === 'pending' && Date.parse(order.expiresAt) > now;
  return {
    canPay: payable,
    canSimulateFailure: payable,
    canRefund: order.paymentStatus === 'paid',
  };
}
