import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '../lib/storage';
import { CART_KEY, CartContext, COUPON_KEY, EMAIL_KEY } from './context';
import { cartReducer, type CartItem } from './reducer';

function usePersistentState<T>(key: string, fallback: T) {
  const [value, setValue] = useState(() => readStorage(key, fallback));
  useEffect(() => writeStorage(key, value), [key, value]);
  return [value, setValue] as const;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(cartReducer, undefined, () =>
    readStorage<CartItem[]>(CART_KEY, []),
  );
  const [email, setEmail] = usePersistentState(EMAIL_KEY, '');
  const [couponCode, setCouponCode] = usePersistentState(COUPON_KEY, '');

  useEffect(() => writeStorage(CART_KEY, items), [items]);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext value={{ items, itemCount, dispatch, email, setEmail, couponCode, setCouponCode }}>
      {children}
    </CartContext>
  );
}
