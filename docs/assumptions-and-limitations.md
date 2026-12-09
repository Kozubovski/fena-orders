# Assumptions and limitations

## Assumptions

- VAT is calculated on the discounted amount; rate from the delivery country (GB 20%, IE 23%).
- Discount and VAT are rounded half-up per line; order totals are the sum of lines.
- Currency and delivery country come from the customer profile, not from the request.
- Products without a price in the customer's currency cannot be ordered.
- Quantity is 1–100 per product per order; duplicate lines are summed before the check (400 otherwise).
- Quote and order creation accept at most 50 input lines, before merging duplicates (400 otherwise).
- The 50-line limit bounds validation work and database transaction size per request, helping keep transactions and row-lock durations short under heavy load. Each API instance enforces it independently; it does not cap concurrent requests or orders across instances. The value is an assessment assumption, to be revisited using real basket sizes and load tests.
- One coupon per order. Coupons belong to a customer (same code can exist for different customers).
- A category coupon needs at least one matching line and discounts only those lines; a whole-order coupon discounts every line.
- Coupon is reserved at order creation, released on expiry, kept (used) after a refund.
- Stock is reserved at order creation, returned on expiry and on refund (a refund assumes nothing was shipped).
- Backorder products can be sold with no stock; their stock goes negative.
- A failed payment keeps the order `pending`; the customer can retry until expiry (10 min, configurable).
- Payment after the deadline is rejected and the order is expired.
- Refunds are full, only for paid orders, processed asynchronously.
- Counters: `completedOrdersCount` +1 on successful payment, `abandonedOrdersCount` +1 on expiry. A refund does not decrement `completedOrdersCount`.
- One confirmation email per paid order, delivered at least once: payment never depends on the email.
- No authentication: the email identifies the customer.
- Refund confirmation email is an addition beyond the PDF: sent after a refund completes (same delivery rules), tracked separately (`refund_email_status`).
- Test tools (`/dev` page, `/dev/*` endpoints, dev bar, Mailpit links) are also beyond the PDF and exist only for local testing. They would not exist in production: the endpoints are unauthenticated and off unless `DEV_TOOLS_ENABLED=true`, and the `/dev` page, its API client, the dev bar and Mailpit links are left out of production builds.

## Limitations

- Emails are at-least-once. If the worker crashes after SMTP accepts a message but before `sent` is saved, the retry sends it again. Exactly-once to SMTP is not possible; each email has a stable `Message-ID` (`<confirmation-{orderId}@…>`) so receivers can deduplicate, and production would add the provider's idempotency key.
- No auth. `GET /orders` without an email lists all orders; order detail, pay and refund need only the order id; the quote returns the customer's name for a known email. Production needs customer auth or per-order access tokens.
- Email enumeration: an unknown email returns a specific error.
- No idempotency keys: a retried `POST /orders` (e.g. a timeout, then the client sends again) creates a second order. Payment and refund are guarded by state (a second pay or refund is rejected), not by key.
- Request and response types are not generated from one source: the API has zod schemas, the web app keeps its own TypeScript types (domain constants, request contracts and the quote type are shared).
- Payments and refunds are simulated; no PSP, webhooks or partial refunds.
- The sweeper completes refunds stuck in `refund_pending` for 5 minutes. That is only safe with the simulation: with a real PSP it must re-enqueue or reconcile, and mark `refund_failed` with an alert, never `refunded` without provider confirmation.
- One currency per customer; no currency conversion.
- No admin UI (products, stock, failed emails are handled by seed/scripts; coupons only via the dev-only test tools).
- No order cancellation by the customer before payment.
- Outbox rows and completed jobs are not archived/cleaned up.
- No rate limiting, metrics or tracing.
