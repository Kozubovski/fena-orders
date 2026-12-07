import { describe, expect, it } from 'vitest';
import { formatMoney, formatVatRate } from '../src/lib/money';

describe('formatMoney', () => {
  it('formats GBP minor units', () => {
    expect(formatMoney(174840, 'GBP')).toBe('£1,748.40');
  });

  it('formats EUR minor units', () => {
    expect(formatMoney(1400, 'EUR')).toBe('€14.00');
  });

  it('formats VAT rates from basis points', () => {
    expect(formatVatRate(2300)).toBe('23%');
  });
});
