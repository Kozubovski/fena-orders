export type ConfirmationOrder = {
  id: string;
  customerName: string;
  currency: 'GBP' | 'EUR';
  vatRateBps: number;
  couponCode: string | null;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  items: { productName: string; quantity: number; unitPriceMinor: number; totalMinor: number }[];
};

export type RenderedEmail = { subject: string; text: string; html: string };

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function moneyFormatter(currency: ConfirmationOrder['currency']) {
  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency });
  return (minor: number) => money.format(minor / 100);
}

export function renderOrderConfirmation(order: ConfirmationOrder): RenderedEmail {
  const format = moneyFormatter(order.currency);
  const vatRate = `${order.vatRateBps / 100}%`;
  const discountLabel = order.couponCode ? `Discount (${order.couponCode})` : 'Discount';

  const totals: [string, string][] = [
    ['Subtotal', format(order.subtotalMinor)],
    ...(order.discountMinor > 0
      ? [[discountLabel, `-${format(order.discountMinor)}`] as [string, string]]
      : []),
    [`VAT (${vatRate})`, format(order.vatMinor)],
    ['Total', format(order.totalMinor)],
  ];

  const subject = `Order confirmation ${order.id}`;

  const text = [
    `Hi ${order.customerName},`,
    '',
    `Thank you for your payment. Your order ${order.id} is confirmed.`,
    '',
    ...order.items.map(
      (item) =>
        `${item.quantity} x ${item.productName} @ ${format(item.unitPriceMinor)} = ${format(item.totalMinor)}`,
    ),
    '',
    ...totals.map(([label, value]) => `${label}: ${value}`),
  ].join('\n');

  const cell = 'style="padding:4px 8px;border-bottom:1px solid #ddd"';
  const right = 'style="padding:4px 8px;border-bottom:1px solid #ddd;text-align:right"';
  const html = `<!DOCTYPE html>
<html>
  <body style="font-family:sans-serif;color:#222">
    <p>Hi ${escapeHtml(order.customerName)},</p>
    <p>Thank you for your payment. Your order <strong>${order.id}</strong> is confirmed.</p>
    <table style="border-collapse:collapse">
      <thead>
        <tr><th ${cell}>Item</th><th ${right}>Qty</th><th ${right}>Unit price</th><th ${right}>Total</th></tr>
      </thead>
      <tbody>
${order.items
  .map(
    (item) =>
      `        <tr><td ${cell}>${escapeHtml(item.productName)}</td><td ${right}>${item.quantity}</td><td ${right}>${format(item.unitPriceMinor)}</td><td ${right}>${format(item.totalMinor)}</td></tr>`,
  )
  .join('\n')}
      </tbody>
      <tfoot>
${totals
  .map(
    ([label, value]) =>
      `        <tr><td colspan="3" ${right}>${escapeHtml(label)}</td><td ${right}>${value}</td></tr>`,
  )
  .join('\n')}
      </tfoot>
    </table>
  </body>
</html>
`;

  return { subject, text, html };
}

export type RefundOrder = ConfirmationOrder & { refundedAt: Date };

export function renderRefundConfirmation(order: RefundOrder): RenderedEmail {
  const format = moneyFormatter(order.currency);
  const refundDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(
    order.refundedAt,
  );
  const amount = format(order.totalMinor);
  const subject = `Your refund for order #${order.id.slice(0, 8)}`;

  const text = [
    `Hi ${order.customerName},`,
    '',
    `We have refunded ${amount} for your order ${order.id} on ${refundDate}.`,
    '',
    'Refunded items:',
    ...order.items.map(
      (item) => `${item.quantity} x ${item.productName} = ${format(item.totalMinor)}`,
    ),
    '',
    `Refunded amount: ${amount}`,
  ].join('\n');

  const cell = 'style="padding:4px 8px;border-bottom:1px solid #ddd"';
  const right = 'style="padding:4px 8px;border-bottom:1px solid #ddd;text-align:right"';
  const html = `<!DOCTYPE html>
<html>
  <body style="font-family:sans-serif;color:#222">
    <p>Hi ${escapeHtml(order.customerName)},</p>
    <p>We have refunded <strong>${amount}</strong> for your order <strong>${order.id}</strong> on ${refundDate}.</p>
    <table style="border-collapse:collapse">
      <thead>
        <tr><th ${cell}>Item</th><th ${right}>Qty</th><th ${right}>Total</th></tr>
      </thead>
      <tbody>
${order.items
  .map(
    (item) =>
      `        <tr><td ${cell}>${escapeHtml(item.productName)}</td><td ${right}>${item.quantity}</td><td ${right}>${format(item.totalMinor)}</td></tr>`,
  )
  .join('\n')}
      </tbody>
      <tfoot>
        <tr><td colspan="2" ${right}>Refunded amount</td><td ${right}>${amount}</td></tr>
      </tfoot>
    </table>
  </body>
</html>
`;

  return { subject, text, html };
}
