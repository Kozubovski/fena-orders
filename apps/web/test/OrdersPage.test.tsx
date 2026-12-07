import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ordersRefetchInterval } from '../src/api/hooks';
import type { OrderSummary } from '../src/api/types';
import { CartProvider } from '../src/cart/CartProvider';
import { OrdersPage } from '../src/pages/OrdersPage';

const order = (id: string): OrderSummary => ({
  id,
  email: 'oliver.bennett@example.co.uk',
  currency: 'GBP',
  totalMinor: 2400,
  status: 'pending',
  paymentStatus: 'pending',
  emailStatus: 'not_required',
  refundEmailStatus: 'not_required',
  itemCount: 1,
  createdAt: '2026-12-06T12:00:00.000Z',
  expiresAt: '2026-12-06T12:15:00.000Z',
});

const FIRST = '11111111-0000-4000-8000-000000000000';
const SECOND = '22222222-0000-4000-8000-000000000000';

describe('OrdersPage', () => {
  const fetchMock = vi.fn(async (url: string) => {
    const body = url.includes(`cursor=${FIRST}`)
      ? { orders: [order(SECOND)], nextCursor: null }
      : { orders: [order(FIRST)], nextCursor: FIRST };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the next page with the cursor and hides the button on the last page', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CartProvider>
          <MemoryRouter>
            <OrdersPage />
          </MemoryRouter>
        </CartProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('#11111111')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('#22222222')).toBeInTheDocument();
    expect(screen.getByText('#11111111')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.at(-1)![0]).toContain(`cursor=${FIRST}`);
  });

  it('polls only while a listed order is still changing', () => {
    const settled = {
      ...order(FIRST),
      status: 'confirmed',
      paymentStatus: 'paid',
      emailStatus: 'sent',
    } as const;
    const refunding = { ...settled, paymentStatus: 'refund_pending' } as const;

    expect(ordersRefetchInterval([{ orders: [settled], nextCursor: null }])).toBe(false);
    expect(
      ordersRefetchInterval([
        { orders: [settled], nextCursor: FIRST },
        { orders: [refunding], nextCursor: null },
      ]),
    ).toBe(5000);
    expect(ordersRefetchInterval([{ orders: [order(SECOND)], nextCursor: null }])).toBe(5000);
  });
});
