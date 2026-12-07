import { useState, type FormEvent } from 'react';
import { useAddDevCoupon, useDevCustomers, useUpdateDevCoupon } from '../api/hooks';
import type { DevCoupon, DevCustomer } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { ErrorText } from '../components/ErrorText';
import { PanelSkeleton } from '../components/Skeleton';
import { errorCode } from '../lib/errors';
import { SCALE_LINKS, SERVICE_LINKS, type ServiceLink } from '../lib/services';

const CATEGORY_LABELS = { furniture: 'Furniture', electronics: 'Electronics' } as const;

function ServiceList({ links }: { links: ServiceLink[] }) {
  return (
    <ul className="service-list">
      {links.map((link) => (
        <li key={link.name}>
          <a href={link.url} target="_blank" rel="noreferrer">
            {link.name} ↗
          </a>
          <span className="muted small">{link.description}</span>
        </li>
      ))}
    </ul>
  );
}

function Services() {
  return (
    <section className="panel" aria-label="Services">
      <h2>Services</h2>
      <ServiceList links={SERVICE_LINKS} />
      <h3 className="muted small">
        Multi-instance mode (<code>pnpm scale:up</code>)
      </h3>
      <ServiceList links={SCALE_LINKS} />
    </section>
  );
}

function CouponStatus({ coupon }: { coupon: DevCoupon }) {
  if (!coupon.expired && !coupon.redeemedAt) {
    return <span className="badge badge-success">Available</span>;
  }
  return (
    <span className="coupon-badges">
      {coupon.redeemedAt && <span className="badge badge-neutral">Used</span>}
      {coupon.expired && <span className="badge badge-danger">Expired</span>}
    </span>
  );
}

function AddCouponForm({ customers }: { customers: DevCustomer[] }) {
  const addCoupon = useAddDevCoupon();
  const [email, setEmail] = useState(customers[0]?.email ?? '');
  const [code, setCode] = useState('');
  const [percentage, setPercentage] = useState('10');
  const [category, setCategory] = useState('');
  const [expired, setExpired] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAdded(null);
    addCoupon.mutate(
      {
        email,
        code: code.trim().toUpperCase(),
        discountPercentage: Number(percentage),
        category: category === 'furniture' || category === 'electronics' ? category : null,
        expired,
      },
      {
        onSuccess: (coupon) => {
          setAdded(coupon.code);
          setCode('');
        },
      },
    );
  };

  return (
    <form className="panel dev-form" onSubmit={submit} aria-label="Add coupon">
      <h2>Add coupon</h2>
      <div className="dev-form-grid">
        <div className="field">
          <label htmlFor="dev-customer">Customer</label>
          <select id="dev-customer" value={email} onChange={(e) => setEmail(e.target.value)}>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.email}>
                {customer.name} ({customer.orderCurrency})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dev-code">Code</label>
          <input
            id="dev-code"
            required
            pattern="[A-Za-z0-9_\-]{2,32}"
            placeholder="e.g. TEST50"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="dev-percentage">Discount %</label>
          <input
            id="dev-percentage"
            type="number"
            required
            min={1}
            max={100}
            value={percentage}
            onChange={(e) => setPercentage(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="dev-category">Applies to</label>
          <select id="dev-category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Whole order</option>
            <option value="furniture">Furniture only</option>
            <option value="electronics">Electronics only</option>
          </select>
        </div>
      </div>
      <div className="dev-form-actions">
        <label className="checkbox">
          <input type="checkbox" checked={expired} onChange={(e) => setExpired(e.target.checked)} />
          Start as expired
        </label>
        <button type="submit" className="primary" disabled={addCoupon.isPending}>
          {addCoupon.isPending ? 'Adding…' : 'Add coupon'}
        </button>
      </div>
      {added && (
        <p className="success-text" role="status">
          Coupon {added} added.
        </p>
      )}
      <ErrorText error={addCoupon.error} />
    </form>
  );
}

function CouponRow({ coupon }: { coupon: DevCoupon }) {
  const update = useUpdateDevCoupon();
  const change = (expired?: boolean, redeemed?: boolean) =>
    update.mutate({ id: coupon.id, change: { expired, redeemed } });

  return (
    <tr>
      <td data-label="Code">
        <code>{coupon.code}</code>
      </td>
      <td data-label="Discount">{coupon.discountPercentage}%</td>
      <td data-label="Applies to">
        {coupon.category ? CATEGORY_LABELS[coupon.category] : 'Whole order'}
      </td>
      <td data-label="Status">
        <CouponStatus coupon={coupon} />
      </td>
      <td data-label="Actions">
        <span className="dev-actions">
          <button
            type="button"
            disabled={update.isPending}
            onClick={() => change(undefined, !coupon.redeemedAt)}
          >
            {coupon.redeemedAt ? 'Release' : 'Mark used'}
          </button>
          <button
            type="button"
            disabled={update.isPending}
            onClick={() => change(!coupon.expired, undefined)}
          >
            {coupon.expired ? 'Unexpire' : 'Expire'}
          </button>
        </span>
        <ErrorText error={update.error} />
      </td>
    </tr>
  );
}

function CustomerCoupons({ customer }: { customer: DevCustomer }) {
  return (
    <section className="panel" aria-label={customer.name}>
      <div className="dev-customer-head">
        <h2>{customer.name}</h2>
        <span className="muted small">
          {customer.email} · {customer.deliveryCountry} · {customer.orderCurrency}
        </span>
      </div>
      {customer.coupons.length === 0 ? (
        <p className="muted">No coupons.</p>
      ) : (
        <table className="stack-table dev-table">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Discount</th>
              <th scope="col">Applies to</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {customer.coupons.map((coupon) => (
              <CouponRow key={coupon.id} coupon={coupon} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function DevToolsPage() {
  const customers = useDevCustomers();

  return (
    <>
      <header className="page-header">
        <h1>Test tools</h1>
        <p className="muted">
          Add coupons and change their state to test edge cases. Changes apply to the next quote
          right away. <code>pnpm db:seed</code> restores the seed data.
        </p>
      </header>

      <Services />

      {customers.isPending && <PanelSkeleton label="Loading customers" />}
      {errorCode(customers.error) === 'route_not_found' ? (
        <EmptyState title="Test tools are disabled">
          <p className="muted">
            Set <code>DEV_TOOLS_ENABLED=true</code> in <code>.env</code> and restart the API.
          </p>
        </EmptyState>
      ) : (
        <ErrorText error={customers.error} />
      )}
      {customers.data && (
        <>
          <AddCouponForm customers={customers.data} />
          {customers.data.map((customer) => (
            <CustomerCoupons key={customer.id} customer={customer} />
          ))}
        </>
      )}
    </>
  );
}
