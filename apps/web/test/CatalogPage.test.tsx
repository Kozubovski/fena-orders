import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../src/api/types';
import { CartProvider } from '../src/cart/CartProvider';
import { CatalogPage } from '../src/pages/CatalogPage';
import { products } from './fixtures';

const catalog: Product[] = [
  ...products,
  { ...products[1]!, id: 'prod_011', name: 'Gift Wrapping', category: null },
];

function Location() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderCatalog(url: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <MemoryRouter initialEntries={[url]}>
          <CatalogPage />
          <Location />
        </MemoryRouter>
      </CartProvider>
    </QueryClientProvider>,
  );
}

const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('CatalogPage category filter', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(catalog), { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('respects the category in the URL', async () => {
    renderCatalog('/?category=furniture');

    await screen.findByText('Oslo 3-Seater Sofa');
    expect(titles()).toEqual(['Oslo 3-Seater Sofa']);
    expect(screen.getByRole('button', { name: /Furniture/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('filters by category, shows counts and updates the URL', async () => {
    renderCatalog('/');
    await screen.findByText('Oslo 3-Seater Sofa');
    const other = screen.getByRole('button', { name: /Other/ });
    expect(within(other).getByText('1')).toBeInTheDocument();

    await userEvent.click(other);

    expect(titles()).toEqual(['Gift Wrapping']);
    expect(screen.getByTestId('search')).toHaveTextContent('?category=other');
  });
});
