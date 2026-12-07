const LABELS: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  paid: 'Paid',
  expired: 'Expired',
  refund_pending: 'Refund pending',
  not_required: 'Not required',
  sent: 'Sent',
  failed: 'Failed',
  in_stock: 'In stock',
  backorder: 'Backorder',
  out_of_stock: 'Out of stock',
};

const TONES: Record<string, string> = {
  confirmed: 'success',
  paid: 'success',
  sent: 'success',
  in_stock: 'success',
  pending: 'warning',
  refund_pending: 'warning',
  backorder: 'warning',
  cancelled: 'danger',
  expired: 'danger',
  failed: 'danger',
  out_of_stock: 'danger',
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const text = LABELS[value] ?? value;
  return (
    <span className={`badge badge-${TONES[value] ?? 'neutral'}`}>
      {label ? `${label}: ${text}` : text}
    </span>
  );
}
