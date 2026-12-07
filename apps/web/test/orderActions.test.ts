import { describe, expect, it } from 'vitest';
import type { PaymentStatus } from '../src/api/types';
import { getAvailableActions } from '../src/lib/orderActions';
import { paidOrder } from './fixtures';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const future = '2026-12-06T12:05:00Z';
const past = '2026-12-06T11:59:59Z';

const order = (paymentStatus: PaymentStatus, expiresAt = future) => ({
  ...paidOrder,
  paymentStatus,
  expiresAt,
});

describe('getAvailableActions', () => {
  it('allows paying a pending order in time', () => {
    expect(getAvailableActions(order('pending'), NOW)).toEqual({
      canPay: true,
      canSimulateFailure: true,
      canRefund: false,
    });
  });

  it('blocks paying a pending order past its deadline', () => {
    expect(getAvailableActions(order('pending', past), NOW)).toEqual({
      canPay: false,
      canSimulateFailure: false,
      canRefund: false,
    });
  });

  it('allows refunding a paid order', () => {
    expect(getAvailableActions(order('paid'), NOW)).toEqual({
      canPay: false,
      canSimulateFailure: false,
      canRefund: true,
    });
  });

  it.each(['refund_pending', 'expired', 'refunded'] as const)(
    'allows nothing when %s',
    (status) => {
      expect(getAvailableActions(order(status), NOW)).toEqual({
        canPay: false,
        canSimulateFailure: false,
        canRefund: false,
      });
    },
  );
});
