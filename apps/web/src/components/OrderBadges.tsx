import type { OrderDetail } from '../api/types';
import { StatusBadge } from './StatusBadge';

type Props = {
  order: Pick<OrderDetail, 'status' | 'paymentStatus' | 'emailStatus' | 'refundEmailStatus'>;
};

export function OrderBadges({ order }: Props) {
  return (
    <div className="card-badges">
      <StatusBadge label="Order" value={order.status} />
      <StatusBadge label="Payment" value={order.paymentStatus} />
      <StatusBadge label="Confirmation email" value={order.emailStatus} />
      {order.refundEmailStatus !== 'not_required' && (
        <StatusBadge label="Refund email" value={order.refundEmailStatus} />
      )}
    </div>
  );
}
