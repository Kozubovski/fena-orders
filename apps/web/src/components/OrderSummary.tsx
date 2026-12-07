import type { QuoteResponse } from '../api/types';
import { formatMoney } from '../lib/money';
import { Totals } from './Totals';

const COUNTRY_NAMES = { GB: 'United Kingdom', IE: 'Ireland' } as const;

export function OrderSummary({ data }: { data: QuoteResponse }) {
  const { customer, quote } = data;
  const money = (minor: number) => formatMoney(minor, quote.currency);
  return (
    <section className="panel" aria-label="Order summary">
      <h2>Summary</h2>
      <p className="muted">
        {customer.name} · {customer.currency} · delivery to{' '}
        {COUNTRY_NAMES[customer.deliveryCountry]}
      </p>
      <ul className="summary-lines">
        {quote.lines.map((line) => (
          <li key={line.productId}>
            <span>
              {line.quantity} × {line.productName}
            </span>
            <span>{money(line.subtotalMinor)}</span>
            {line.discountMinor > 0 && (
              <span className="summary-discount">Discount -{money(line.discountMinor)}</span>
            )}
          </li>
        ))}
      </ul>
      <Totals
        currency={quote.currency}
        subtotalMinor={quote.subtotalMinor}
        discountMinor={quote.discountMinor}
        coupon={quote.coupon}
        vatRateBps={quote.vatRateBps}
        vatMinor={quote.vatMinor}
        totalMinor={quote.totalMinor}
      />
    </section>
  );
}
