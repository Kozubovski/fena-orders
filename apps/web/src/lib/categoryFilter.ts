import type { Product } from '../api/types';

export const CATEGORY_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'furniture', label: 'Furniture' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'other', label: 'Other' },
] as const;

export type CategoryFilterValue = (typeof CATEGORY_FILTERS)[number]['value'];

export function parseCategory(value: string | null): CategoryFilterValue {
  return CATEGORY_FILTERS.find((filter) => filter.value === value)?.value ?? 'all';
}

export function matchesCategory(product: Product, filter: CategoryFilterValue) {
  if (filter === 'all') {
    return true;
  }
  return filter === 'other' ? product.category === null : product.category === filter;
}
