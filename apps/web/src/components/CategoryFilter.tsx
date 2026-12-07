import type { Product } from '../api/types';
import { CATEGORY_FILTERS, matchesCategory, type CategoryFilterValue } from '../lib/categoryFilter';

type Props = {
  products: Product[];
  value: CategoryFilterValue;
  onChange: (value: CategoryFilterValue) => void;
};

export function CategoryFilter({ products, value, onChange }: Props) {
  return (
    <div className="pill-group" role="group" aria-label="Filter by category">
      {CATEGORY_FILTERS.map((filter) => (
        <button
          key={filter.value}
          type="button"
          className="pill"
          aria-pressed={value === filter.value}
          onClick={() => onChange(filter.value)}
        >
          {filter.label}
          <span className="pill-count">
            {products.filter((product) => matchesCategory(product, filter.value)).length}
          </span>
        </button>
      ))}
    </div>
  );
}
