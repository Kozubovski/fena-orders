import { Link, useParams } from 'react-router';
import { useOrder } from '../api/hooks';
import type { OrderDetail } from '../api/types';
import { ErrorText } from '../components/ErrorText';
import { OrderActions } from '../components/OrderActions';
import { OrderBadges } from '../components/OrderBadges';
import { ProductImage } from '../components/ProductImage';
import { PanelSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { Totals } from '../components/Totals';
import { errorCode } from '../lib/errors';
import { formatMoney } from '../lib/money';
import { mailpitSearchUrl } from '../lib/services';

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

function OrderView({ order }: { order: OrderDetail }) {
  const money = (minor: number) => formatMoney(minor, order.currency);

  return (
    <>
      <div className="order-header">
        <h1>Order #{order.id.slice(0, 8)}</h1>
        <OrderBadges order={order} />
      </div>
      <p className="muted">
        {order.customer.name} · {order.email} · placed{' '}
        {timeFormat.format(new Date(order.createdAt))}
        {import.meta.env.DEV && (
          <>
            {' · '}
            <a href={mailpitSearchUrl(order.email)} target="_blank" rel="noreferrer">
              Emails in Mailpit ↗
            </a>
          </>
        )}
      </p>
      <OrderActions order={order} />

      <section className="panel">
        <h2>Items</h2>
        <table className="stack-table items-table">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Unit price</th>
              <th scope="col">Qty</th>
              <th scope="col">Discount</th>
              <th scope="col">VAT</th>
              <th scope="col">Line total</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.productId}>
                <td data-label="Product">
                  <span className="item-product">
                    <ProductImage
                      productId={item.productId}
                      name={item.productName}
                      category={item.category}
                      size="thumb"
                    />
                    {item.productName}
                  </span>
                </td>
                <td data-label="Unit price">{money(item.unitPriceMinor)}</td>
                <td data-label="Qty">{item.quantity}</td>
                <td data-label="Discount">
                  {item.discountMinor > 0 ? `-${money(item.discountMinor)}` : '–'}
                </td>
                <td data-label="VAT">{money(item.vatMinor)}</td>
                <td data-label="Line total">{money(item.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Totals
          currency={order.currency}
          subtotalMinor={order.subtotalMinor}
          discountMinor={order.discountMinor}
          coupon={order.coupon}
          vatRateBps={order.vatRateBps}
          vatMinor={order.vatMinor}
          totalMinor={order.totalMinor}
        />
      </section>

      <section className="panel">
        <h2>Payment attempts</h2>
        {order.paymentAttempts.length === 0 ? (
          <p className="muted">
            {order.paymentStatus === 'pending'
              ? 'No payment attempts yet.'
              : 'No payment attempts.'}
          </p>
        ) : (
          <ul className="attempts">
            {order.paymentAttempts.map((attempt) => (
              <li key={attempt.id}>
                <StatusBadge value={attempt.outcome === 'succeeded' ? 'paid' : 'failed'} />{' '}
                {timeFormat.format(new Date(attempt.createdAt))}
                {attempt.failureReason && ` · ${attempt.failureReason.replaceAll('_', ' ')}`}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function OrderPage() {
  const { id = '' } = useParams();
  const order = useOrder(id);

  if (order.isPending) {
    return <PanelSkeleton label="Loading order" />;
  }
  if (order.isError) {
    const code = errorCode(order.error);
    return (
      <>
        <h1>
          {code === 'order_not_found' || code === 'validation_error' ? 'Order not found' : 'Error'}
        </h1>
        <ErrorText error={order.error} />
        <Link to="/orders">Back to orders</Link>
      </>
    );
  }
  return <OrderView order={order.data} />;
}
