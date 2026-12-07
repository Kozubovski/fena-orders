import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Product } from '../src/api/types';
import { useCart } from '../src/cart/context';
import { CartProvider } from '../src/cart/CartProvider';
import { ProductCard } from '../src/components/ProductCard';
import { products } from './fixtures';

function CartItems() {
  const { items } = useCart();
  return <output data-testid="items">{JSON.stringify(items)}</output>;
}

function renderCard(product: Product) {
  localStorage.clear();
  render(
    <CartProvider>
      <ProductCard product={product} />
      <CartItems />
    </CartProvider>,
  );
}

describe('ProductCard', () => {
  it('shows only the prices that exist', () => {
    renderCard({ ...products[0]!, priceList: { gbpMinor: 15900 } });

    expect(screen.getByText(/£159\.00/)).toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });

  it('cannot be added when out of stock', () => {
    renderCard({ ...products[0]!, availability: 'out_of_stock' });

    expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
    expect(screen.getByText(/not available on backorder/)).toBeInTheDocument();
  });

  it('adds the chosen quantity to the cart', async () => {
    renderCard(products[0]!);

    await userEvent.click(screen.getByLabelText('Increase quantity of Oslo 3-Seater Sofa'));
    await userEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(screen.getByTestId('items')).toHaveTextContent(
      '[{"productId":"prod_001","quantity":2}]',
    );
    expect(screen.getByRole('button', { name: 'Added ✓' })).toBeInTheDocument();
  });
});
