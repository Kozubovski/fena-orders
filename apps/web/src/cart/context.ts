import { createContext, use } from 'react';
import type { CartAction, CartItem } from './reducer';

export const CART_KEY = 'fena.cart';
export const EMAIL_KEY = 'fena.email';
export const COUPON_KEY = 'fena.coupon';

export type CartContextValue = {
  items: CartItem[];
  itemCount: number;
  dispatch: (action: CartAction) => void;
  email: string;
  setEmail: (email: string) => void;
  couponCode: string;
  setCouponCode: (code: string) => void;
};

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const context = use(CartContext);
  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return context;
}
