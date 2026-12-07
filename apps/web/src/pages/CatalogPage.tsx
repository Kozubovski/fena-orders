import { Link, useSearchParams } from 'react-router';
import { useProducts } from '../api/hooks';
import { CategoryFilter } from '../components/CategoryFilter';
import { EmptyState } from '../components/EmptyState';
import { ErrorText } from '../components/ErrorText';
import { ProductCard } from '../components/ProductCard';
import { CardSkeletons } from '../components/Skeleton';
import { matchesCategory, parseCategory } from '../lib/categoryFilter';

export function CatalogPage() {
  const products = useProducts();
  const [searchParams, setSearchParams] = useSearchParams();
  const category = parseCategory(searchParams.get('category'));
  const visible = products.data?.filter((product) => matchesCategory(product, category)) ?? [];

  return (
    <>
      <div className="page-header">
        <h1>Shop</h1>
        <p className="muted">Furniture and electronics, delivered to the UK and Ireland.</p>
      </div>
      {products.isPending && <CardSkeletons />}
      <ErrorText error={products.error} />
      {products.data && (
        <>
          <CategoryFilter
            products={products.data}
            value={category}
            onChange={(value) => setSearchParams(value === 'all' ? {} : { category: value })}
          />
          {visible.length === 0 ? (
            <EmptyState title="No products in this category">
              <Link to="/" className="button primary">
                Show all products
              </Link>
            </EmptyState>
          ) : (
            <div className="grid">
              {visible.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
