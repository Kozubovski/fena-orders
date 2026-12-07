import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CART_KEY, useCart } from '../src/cart/context';
import { CartProvider } from '../src/cart/CartProvider';
import { cartReducer, clampQuantity, type CartItem } from '../src/cart/reducer';

describe('clampQuantity', () => {
  it('keeps quantities within 1..100', () => {
    expect([500, 0, -3, Number.NaN, 2.7, 42].map(clampQuantity)).toEqual([100, 1, 1, 1, 2, 42]);
  });
});

describe('cartReducer', () => {
  const items: CartItem[] = [{ productId: 'prod_001', quantity: 1 }];

  it('merges added items', () => {
    const next = cartReducer(items, { type: 'add', productId: 'prod_001', quantity: 2 });
    expect(next).toEqual([{ productId: 'prod_001', quantity: 3 }]);
  });

  it('appends new items', () => {
    const next = cartReducer(items, { type: 'add', productId: 'prod_002', quantity: 1 });
    expect(next).toHaveLength(2);
  });

  it('sets quantity within 1..100', () => {
    expect(cartReducer(items, { type: 'setQuantity', productId: 'prod_001', quantity: 5 })).toEqual(
      [{ productId: 'prod_001', quantity: 5 }],
    );
    expect(
      cartReducer(items, { type: 'setQuantity', productId: 'prod_001', quantity: 0 })[0]!.quantity,
    ).toBe(1);
    expect(
      cartReducer(items, { type: 'setQuantity', productId: 'prod_001', quantity: 500 })[0]!
        .quantity,
    ).toBe(100);
  });

  it('removes and clears', () => {
    expect(cartReducer(items, { type: 'remove', productId: 'prod_001' })).toEqual([]);
    expect(cartReducer(items, { type: 'clear' })).toEqual([]);
  });
});

describe('CartProvider', () => {
  function Probe() {
    const { itemCount, dispatch } = useCart();
    return (
      <button
        type="button"
        onClick={() => dispatch({ type: 'add', productId: 'prod_006', quantity: 2 })}
      >
        {itemCount}
      </button>
    );
  }

  it('persists the cart to localStorage and restores it', () => {
    const { unmount } = render(
      <CartProvider>
        <Probe />
      </CartProvider>,
    );
    act(() => screen.getByRole('button').click());

    expect(JSON.parse(localStorage.getItem(CART_KEY)!)).toEqual([
      { productId: 'prod_006', quantity: 2 },
    ]);

    unmount();
    render(
      <CartProvider>
        <Probe />
      </CartProvider>,
    );
    expect(screen.getByRole('button')).toHaveTextContent('2');
  });

  it('survives corrupted storage', () => {
    localStorage.setItem(CART_KEY, '{not json');
    render(
      <CartProvider>
        <Probe />
      </CartProvider>,
    );
    expect(screen.getByRole('button')).toHaveTextContent('0');
  });
});
