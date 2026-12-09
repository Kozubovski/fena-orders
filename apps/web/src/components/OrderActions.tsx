import type { ReactNode } from 'react';
import { usePayOrder, useRefundOrder } from '../api/hooks';
import type { OrderDetail } from '../api/types';
import { useCountdown } from '../lib/countdown';
import { formatMoney } from '../lib/money';
import { getAvailableActions } from '../lib/orderActions';
import { ErrorText } from './ErrorText';

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const formatTime = (iso: string) => timeFormat.format(new Date(iso));

function Callout({
  tone,
  title,
  children,
}: {
  tone: 'success' | 'danger' | 'info';
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={`callout callout-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="callout-icon" aria-hidden="true">
        {tone === 'success' ? '✓' : tone === 'danger' ? '!' : 'i'}
      </span>
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}

function stateText(order: OrderDetail, canPay: boolean): { title: string; detail: string } {
  switch (order.paymentStatus) {
    case 'pending':
      return canPay
        ? {
            title: 'Complete your payment',
            detail: 'Your items are reserved until the timer ends.',
          }
        : { title: 'Payment window closed', detail: 'This order is being cancelled.' };
    case 'paid':
      return {
        title: 'Paid',
        detail: order.paidAt ? `Paid on ${formatTime(order.paidAt)}.` : 'Payment received.',
      };
    case 'refund_pending':
      return { title: 'Refund in progress', detail: 'This usually takes a few seconds.' };
    case 'refunded':
      return {
        title: 'Refunded',
        detail: order.refundedAt
          ? `Fully refunded on ${formatTime(order.refundedAt)}.`
          : 'Fully refunded.',
      };
    case 'expired': {
      const minutes = Math.round(
        (Date.parse(order.expiresAt) - Date.parse(order.createdAt)) / 60_000,
      );
      return {
        title: 'Expired',
        detail: `No payment was made within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}. The order expired on ${formatTime(order.expiresAt)}.`,
      };
    }
  }
}

export function OrderActions({ order }: { order: OrderDetail }) {
  const { now, remainingMs, label } = useCountdown(order.expiresAt);
  const pay = usePayOrder(order.id);
  const refund = useRefundOrder(order.id);
  const actions = getAvailableActions(order, now);
  const busy = pay.isPending || refund.isPending;
  const total = formatMoney(order.totalMinor, order.currency);
  const attempt = pay.isPending ? undefined : pay.data?.attempt;
  const windowMs = Date.parse(order.expiresAt) - Date.parse(order.createdAt);
  const progress = windowMs > 0 ? Math.min(100, (remainingMs / windowMs) * 100) : 0;
  const { title, detail } = stateText(order, actions.canPay);

  return (
    <section className="panel order-actions" aria-label="Payment">
      <div className="order-actions-head">
        <div>
          <h2>{title}</h2>
          <p className="muted">{detail}</p>
        </div>
        <div className="order-actions-total">
          <span className="muted small">Total</span>
          <strong>{total}</strong>
        </div>
      </div>

      {actions.canPay && (
        <div className="timer" aria-live="off">
          <div className="timer-row">
            <span className="muted small">Time left to pay</span>
            <span className="timer-value">{label}</span>
          </div>
          <div className="timer-track" aria-hidden="true">
            <div className="timer-bar" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {(actions.canPay || actions.canRefund) && (
        <div className="order-actions-buttons">
          {actions.canPay && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => pay.mutate('success')}
            >
              {pay.isPending ? 'Processing…' : `Pay ${total}`}
            </button>
          )}
          {actions.canSimulateFailure && (
            <button type="button" disabled={busy} onClick={() => pay.mutate('failure')}>
              Simulate declined card
            </button>
          )}
          {actions.canRefund && (
            <button type="button" disabled={busy} onClick={() => refund.mutate()}>
              {refund.isPending ? 'Requesting…' : 'Request full refund'}
            </button>
          )}
          {actions.canPay && <span className="muted small">Payments are simulated.</span>}
        </div>
      )}

      {attempt?.outcome === 'failure' && actions.canPay && (
        <Callout tone="danger" title="Payment declined">
          The card was declined (simulated). No money was taken and your items are still reserved,
          so you can try again.
        </Callout>
      )}
      {attempt?.outcome === 'success' && (
        <Callout tone="success" title="Payment received">
          Thank you! A confirmation email is on its way to {order.email}.
        </Callout>
      )}
      {refund.isSuccess && order.paymentStatus !== 'refunded' && (
        <Callout tone="info" title="Refund requested">
          We will email {order.email} once it is processed.
        </Callout>
      )}
      <ErrorText error={pay.error ?? refund.error} />
    </section>
  );
}
