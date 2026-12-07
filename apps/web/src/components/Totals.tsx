import type { Currency } from '@fena/shared';
import { formatMoney, formatVatRate } from '../lib/money';

export type TotalsProps = {
  currency: Currency;
  subtotalMinor: number;
  discountMinor: number;
  coupon: { code: string; discountPercentage: number } | null;
  vatRateBps: number;
  vatMinor: number;
  totalMinor: number;
};

export function Totals(props: TotalsProps) {
  const money = (minor: number) => formatMoney(minor, props.currency);
  return (
    <dl className="totals">
      <dt>Subtotal</dt>
      <dd>{money(props.subtotalMinor)}</dd>
      {props.coupon && (
        <>
          <dt>
            Discount ({props.coupon.code}, {props.coupon.discountPercentage}%)
          </dt>
          <dd>-{money(props.discountMinor)}</dd>
        </>
      )}
      <dt>VAT ({formatVatRate(props.vatRateBps)})</dt>
      <dd>{money(props.vatMinor)}</dd>
      <dt className="totals-grand">Total</dt>
      <dd className="totals-grand">{money(props.totalMinor)}</dd>
    </dl>
  );
}
