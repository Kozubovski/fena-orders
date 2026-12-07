import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OrderSummary } from '../src/components/OrderSummary';
import { quoteResponse } from './fixtures';

describe('OrderSummary', () => {
  it('shows the customer, discount, VAT and total in the order currency', () => {
    render(<OrderSummary data={quoteResponse} />);

    expect(screen.getByText(/Aoife Murphy · EUR · delivery to Ireland/)).toBeInTheDocument();
    expect(screen.getByText('Discount (WELCOME10, 10%)')).toBeInTheDocument();
    expect(screen.getAllByText('-€104.90')).toHaveLength(1);
    expect(screen.getByText('VAT (23%)')).toBeInTheDocument();
    expect(screen.getByText('€217.14')).toBeInTheDocument();
    expect(screen.getByText('€1,161.24')).toBeInTheDocument();
  });
});
