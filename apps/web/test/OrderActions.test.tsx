import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrderDetail } from '../src/api/types';
import { OrderActions } from '../src/components/OrderActions';
import { paidOrder } from './fixtures';

const inTenMinutes = () => new Date(Date.now() + 10 * 60_000).toISOString();

function renderActions(order: OrderDetail) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OrderActions order={order} />
    </QueryClientProvider>,
  );
}

describe('OrderActions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a declined card callout and keeps the order payable', async () => {
    const pending = {
      ...paidOrder,
      paymentStatus: 'pending',
      status: 'pending',
      createdAt: new Date().toISOString(),
      expiresAt: inTenMinutes(),
    } satisfies OrderDetail;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              order: pending,
              attempt: { outcome: 'failure', failureReason: 'card_declined' },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    renderActions(pending);

    await userEvent.click(screen.getByRole('button', { name: 'Simulate declined card' }));

    expect(await screen.findByText('Payment declined')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Pay / })).toBeEnabled();
  });

  it('explains an expired order and offers no actions', () => {
    renderActions({ ...paidOrder, paymentStatus: 'expired', status: 'cancelled', paidAt: null });

    expect(screen.getByRole('heading', { name: 'Expired' })).toBeInTheDocument();
    expect(screen.getByText(/No payment was made within 10 minutes/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('uses the order payment window in the expired message', () => {
    renderActions({
      ...paidOrder,
      paymentStatus: 'expired',
      status: 'cancelled',
      paidAt: null,
      createdAt: '2026-12-06T12:00:00Z',
      expiresAt: '2026-12-06T12:01:00Z',
    });

    expect(screen.getByText(/No payment was made within 1 minute\./)).toBeInTheDocument();
  });
});
