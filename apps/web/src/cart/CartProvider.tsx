import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { parseString, readStorage, writeStorage } from '../lib/storage';
import { CART_KEY, CartContext, COUPON_KEY, EMAIL_KEY } from './context';
import { cartReducer, parseCart } from './reducer';

function usePersistentString(key: string) {
  const [value, setValue] = useState(() => readStorage(key, '', parseString));
  useEffect(() => writeStorage(key, value), [key, value]);
  return [value, setValue] as const;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(cartReducer, undefined, () =>
    readStorage(CART_KEY, [], parseCart),
  );
  const [email, setEmail] = usePersistentString(EMAIL_KEY);
  const [couponCode, setCouponCode] = usePersistentString(COUPON_KEY);

  useEffect(() => writeStorage(CART_KEY, items), [items]);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext value={{ items, itemCount, dispatch, email, setEmail, couponCode, setCouponCode }}>
      {children}
    </CartContext>
  );
}
