export const MAX_QUANTITY = 100;

export type CartItem = { productId: string; quantity: number };

export type CartAction =
  | { type: 'add'; productId: string; quantity: number }
  | { type: 'setQuantity'; productId: string; quantity: number }
  | { type: 'remove'; productId: string }
  | { type: 'clear' };

export function clampQuantity(quantity: number) {
  return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(quantity) || 1));
}

export function cartReducer(items: CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'add': {
      const existing = items.find((item) => item.productId === action.productId);
      if (!existing) {
        return [
          ...items,
          { productId: action.productId, quantity: clampQuantity(action.quantity) },
        ];
      }
      return items.map((item) =>
        item.productId === action.productId
          ? { ...item, quantity: clampQuantity(item.quantity + action.quantity) }
          : item,
      );
    }
    case 'setQuantity':
      return items.map((item) =>
        item.productId === action.productId
          ? { ...item, quantity: clampQuantity(action.quantity) }
          : item,
      );
    case 'remove':
      return items.filter((item) => item.productId !== action.productId);
    case 'clear':
      return [];
  }
}
