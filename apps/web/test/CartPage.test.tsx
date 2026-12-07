import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_KEY } from '../src/cart/context';
import { CartProvider } from '../src/cart/CartProvider';
import { CartPage } from '../src/pages/CartPage';
import { paidOrder, products, quoteResponse } from './fixtures';

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('CartPage', () => {
  beforeEach(() => {
    localStorage.setItem(CART_KEY, JSON.stringify([{ productId: 'prod_001', quantity: 1 }]));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/products') {
          return json(200, products);
        }
        return json(404, {
          error: { code: 'customer_not_found', message: 'No customer exists with this email' },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const renderPage = (onRender: () => void = () => {}) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CartProvider>
          <MemoryRouter>
            <Profiler id="cart" onRender={onRender}>
              <CartPage />
            </Profiler>
          </MemoryRouter>
        </CartProvider>
      </QueryClientProvider>,
    );

  it('shows an unknown email error under the email field', async () => {
    renderPage();

    expect(await screen.findByText('Oslo 3-Seater Sofa')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Email'), 'nobody@example.com');

    const error = await screen.findByText(
      'We could not find a customer with this email address.',
      {},
      { timeout: 2000 },
    );
    expect(error).toHaveAttribute('id', 'email-error');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('stops re-rendering once the quote request has settled', async () => {
    let commits = 0;
    renderPage(() => {
      commits += 1;
    });

    await userEvent.type(screen.getByLabelText('Email'), 'nobody@example.com');
    await screen.findByText(
      'We could not find a customer with this email address.',
      {},
      {
        timeout: 2000,
      },
    );
    const settledCommits = commits;
    await new Promise((resolve) => setTimeout(resolve, 1000));

    expect(commits).toBe(settledCommits);
  });

  it('explains an invalid email format after the field is left', async () => {
    renderPage();
    const input = await screen.findByLabelText('Email');

    await userEvent.type(input, 'oliver@');
    expect(screen.queryByText(/valid email address/)).not.toBeInTheDocument();
    await userEvent.tab();

    const error = screen.getByText('Enter a valid email address, e.g. name@example.com.');
    expect(error).toHaveAttribute('id', 'email-error');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-error');
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();

    await userEvent.type(input, 'example.com');
    expect(screen.queryByText(/valid email address/)).not.toBeInTheDocument();
  });
});

describe('CartPage checkout', () => {
  function OrderRoute() {
    return <p>Order {useParams().id}</p>;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('places the order, clears the cart and opens the order page', async () => {
    localStorage.setItem(CART_KEY, JSON.stringify([{ productId: 'prod_001', quantity: 1 }]));
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/products') return json(200, products);
      if (url === '/api/orders/quote') return json(200, quoteResponse);
      if (url === '/api/orders' && init?.method === 'POST') return json(201, paidOrder);
      return json(404, { error: { code: 'route_not_found', message: 'Not found' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <CartProvider>
          <MemoryRouter initialEntries={['/cart']}>
            <Routes>
              <Route path="/cart" element={<CartPage />} />
              <Route path="/orders/:id" element={<OrderRoute />} />
            </Routes>
          </MemoryRouter>
        </CartProvider>
      </QueryClientProvider>,
    );

    await userEvent.type(await screen.findByLabelText('Email'), 'aoife.murphy@example.ie');
    const placeOrder = screen.getByRole('button', { name: 'Place order' });
    await vi.waitFor(() => expect(placeOrder).toBeEnabled(), { timeout: 2000 });
    await userEvent.click(placeOrder);

    expect(await screen.findByText(`Order ${paidOrder.id}`)).toBeInTheDocument();
    const create = fetchMock.mock.calls.find(
      ([url, init]) => url === '/api/orders' && init?.method === 'POST',
    );
    expect(JSON.parse(create![1]!.body as string)).toMatchObject({
      email: 'aoife.murphy@example.ie',
      items: [{ productId: 'prod_001', quantity: 1 }],
    });
    expect(JSON.parse(localStorage.getItem(CART_KEY)!)).toEqual([]);
  });
});
