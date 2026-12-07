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

// Keeps only well-formed items from storage and merges duplicates within the limit.
export function parseCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.reduce<CartItem[]>((items, item: unknown) => {
    if (typeof item !== 'object' || item === null) {
      return items;
    }
    const { productId, quantity } = item as Record<string, unknown>;
    if (typeof productId !== 'string' || productId === '' || typeof quantity !== 'number') {
      return items;
    }
    return cartReducer(items, { type: 'add', productId, quantity });
  }, []);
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
