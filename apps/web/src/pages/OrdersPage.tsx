import { useState } from 'react';
import { Link } from 'react-router';
import { useOrders } from '../api/hooks';
import { useCart } from '../cart/context';
import { EmptyState } from '../components/EmptyState';
import { ErrorText } from '../components/ErrorText';
import { PanelSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { formatMoney } from '../lib/money';
import { useDebouncedValue } from '../lib/useDebouncedValue';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function OrdersPage() {
  const { email: savedEmail } = useCart();
  const [email, setEmail] = useState(savedEmail);
  const debouncedEmail = useDebouncedValue(email.trim());
  const orders = useOrders(debouncedEmail || undefined);
  const rows = orders.data?.pages.flatMap((page) => page.orders);

  return (
    <>
      <h1>Orders</h1>
      <div className="field filter">
        <label htmlFor="orders-email">Filter by email</label>
        <input
          id="orders-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      {orders.isPending && <PanelSkeleton label="Loading orders" />}
      <ErrorText error={orders.error} />
      {rows?.length === 0 && (
        <EmptyState title="No orders found">
          <Link to="/" className="button primary">
            Browse products
          </Link>
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <table className="stack-table orders-table">
          <thead>
            <tr>
              <th scope="col">Created</th>
              <th scope="col">Order</th>
              <th scope="col">Items</th>
              <th scope="col">Total</th>
              <th scope="col">Status</th>
              <th scope="col">Payment</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((order) => (
              <tr key={order.id}>
                <td data-label="Created">{dateFormat.format(new Date(order.createdAt))}</td>
                <td data-label="Order">
                  <Link to={`/orders/${order.id}`}>#{order.id.slice(0, 8)}</Link>
                </td>
                <td data-label="Items">{order.itemCount}</td>
                <td data-label="Total">{formatMoney(order.totalMinor, order.currency)}</td>
                <td data-label="Status">
                  <StatusBadge value={order.status} />
                </td>
                <td data-label="Payment">
                  <StatusBadge value={order.paymentStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {orders.hasNextPage && (
        <div className="load-more">
          <button
            type="button"
            onClick={() => orders.fetchNextPage()}
            disabled={orders.isFetchingNextPage}
          >
            {orders.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </>
  );
}
