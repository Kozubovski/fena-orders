import { useEffect, useState } from 'react';
import type { Product } from '../api/types';
import { useCart } from '../cart/context';
import { formatMoney } from '../lib/money';
import { ProductImage } from './ProductImage';
import { QuantityStepper } from './QuantityStepper';
import { StatusBadge } from './StatusBadge';

function prices(product: Product) {
  const list = [];
  if (product.priceList.gbpMinor !== undefined) {
    list.push(formatMoney(product.priceList.gbpMinor, 'GBP'));
  }
  if (product.priceList.eurMinor !== undefined) {
    list.push(formatMoney(product.priceList.eurMinor, 'EUR'));
  }
  return list;
}

export function ProductCard({ product }: { product: Product }) {
  const { dispatch } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const soldOut = product.availability === 'out_of_stock';
  const [primary, secondary] = prices(product);

  useEffect(() => {
    if (!added) {
      return;
    }
    const timer = setTimeout(() => setAdded(false), 1500);
    return () => clearTimeout(timer);
  }, [added]);

  const add = () => {
    dispatch({ type: 'add', productId: product.id, quantity });
    setAdded(true);
  };

  return (
    <article className="card product-card">
      <div className="product-media">
        <ProductImage productId={product.id} name={product.name} category={product.category} />
        {product.category && <span className="badge badge-overlay">{product.category}</span>}
      </div>
      <h2 className="card-title">{product.name}</h2>
      <p className="muted card-description">{product.shortDescription}</p>
      <div className="price-row">
        <p className="price">
          {primary} <span className="muted small">excl. VAT</span>
          {secondary && <span className="price-secondary">{secondary}</span>}
        </p>
        <StatusBadge value={product.availability} />
      </div>
      {soldOut ? (
        <p className="muted small sold-out-note">Out of stock and not available on backorder.</p>
      ) : (
        <div className="card-actions">
          <QuantityStepper value={quantity} onChange={setQuantity} label={product.name} />
          <button type="button" className="primary grow" onClick={add}>
            {added ? 'Added ✓' : 'Add to cart'}
          </button>
        </div>
      )}
      <span className="visually-hidden" aria-live="polite">
        {added ? `${product.name} added to cart` : ''}
      </span>
    </article>
  );
}
