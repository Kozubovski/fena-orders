import type { Currency } from '@fena/shared';

const formatters = new Map<Currency, Intl.NumberFormat>();

export function formatMoney(minor: number, currency: Currency): string {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency });
    formatters.set(currency, formatter);
  }
  return formatter.format(minor / 100);
}

export function formatVatRate(vatRateBps: number): string {
  return `${vatRateBps / 100}%`;
}
