# Production readiness

## Security

- [ ] Customer authentication (sessions or OIDC); orders visible only to their owner
- [ ] Admin roles for products, stock, coupons and refunds
- [ ] No dev tools in production: `DEV_TOOLS_ENABLED` unset (endpoints not registered), a real admin panel with auth instead of `/dev`
- [ ] Generic errors for unknown emails (no enumeration)
- [ ] Rate limiting per IP and per customer; request size limits
- [ ] Strict CORS, security headers, HTTPS only
- [ ] Secrets in a secret manager, not `.env`; least-privilege DB user

## Payments

- [ ] Real PSP integration (hosted checkout or payment intents)
- [ ] Signed webhooks as the source of payment status
- [ ] Idempotency keys on create order, pay and refund
- [ ] Reconciliation job between PSP and orders; partial refunds

## Email

- [ ] Real provider (SES, Postmark…) with SPF/DKIM/DMARC
- [ ] Provider idempotency key per email to close the at-least-once resend window
- [ ] Alert when the sweeper re-enqueues emails or finishes stuck refunds (it signals lost jobs)
- [ ] Bounce and complaint handling; templates with i18n
- [ ] Alert and admin view for permanently failed emails

## Data

- [ ] Managed Postgres with backups, PITR and a read replica
- [ ] Migrations in CI/CD before deploy, backward compatible
- [ ] Outbox and completed-job cleanup; data retention policy (GDPR)
- [ ] Indexes on `orders (created_at, id)` and `(email, created_at, id)` for the paged order list
- [ ] Money and order audit trail

## Observability

- [ ] Structured logs shipped centrally with request/order correlation ids
- [ ] Metrics: orders, payment success rate, queue depth/lag, email failures, expiry count
- [ ] Tracing across API → outbox → worker
- [ ] Alerts on queue backlog, failed jobs, error rate, DB saturation

## Scaling

- [ ] API autoscaling behind a managed LB (stateless already)
- [ ] Workers scaled per queue (orders vs emails) on queue depth
- [ ] Redis HA with persistence; Postgres connection pooling (PgBouncer)
- [ ] Load test for checkout and last-unit contention
- [ ] SSE/WebSockets or longer polling intervals under high traffic

## Delivery / CI

- [ ] CI pipeline: `pnpm check` on every PR
- [ ] Production images (built JS, non-root user, prod deps only)
- [ ] Staging environment with seed data; blue/green or rolling deploys
- [ ] E2E tests (Playwright) for the main demo flows
- [ ] Dependency and container scanning
