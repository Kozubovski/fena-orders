import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OrderBadges } from '../src/components/OrderBadges';
import { paidOrder } from './fixtures';

describe('OrderBadges', () => {
  it('shows the confirmation email and hides the refund email until needed', () => {
    render(<OrderBadges order={paidOrder} />);

    expect(screen.getByText('Confirmation email: Sent')).toBeInTheDocument();
    expect(screen.queryByText(/Refund email/)).not.toBeInTheDocument();
  });

  it('shows the refund email status after a refund', () => {
    render(
      <OrderBadges
        order={{
          ...paidOrder,
          status: 'refunded',
          paymentStatus: 'refunded',
          refundEmailStatus: 'pending',
        }}
      />,
    );

    expect(screen.getByText('Refund email: Pending')).toBeInTheDocument();
  });
});
