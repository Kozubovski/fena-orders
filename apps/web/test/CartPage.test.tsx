import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_KEY } from '../src/cart/context';
import { CartProvider } from '../src/cart/CartProvider';
import { CartPage } from '../src/pages/CartPage';
import { products } from './fixtures';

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
});
