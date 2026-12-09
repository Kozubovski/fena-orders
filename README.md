# Fena Orders

Orders module for an e-commerce platform: live price quotes with VAT and coupons, order creation with stock and coupon reservation, simulated payments, automatic expiry after 10 minutes, confirmation emails with retries, and refunds. Stack: TypeScript monorepo with a Fastify API, a BullMQ worker, a React web app, PostgreSQL (Drizzle) and Redis. Seed data is synthetic (confirmed with the recruiter).

| Catalog                                  | Cart with live quote (VAT + coupon) |
| ---------------------------------------- | ----------------------------------- |
| ![Catalog](docs/screenshots/catalog.png) | ![Cart](docs/screenshots/cart.png)  |

## Quick start

Prerequisites: Node.js 24 (`nvm use`), pnpm 10 (`corepack enable`), Docker with Compose.

```bash
cp .env.example .env
pnpm install
pnpm infra:up
pnpm db:migrate && pnpm db:seed
pnpm dev
```

Port conflict with a local Postgres/Redis? Change `POSTGRES_PORT`/`REDIS_PORT` and the matching `DATABASE_URL`/`REDIS_URL` in `.env` (same for `SMTP_PORT`/`MAILPIT_UI_PORT`).

| Service             | URL                        |
| ------------------- | -------------------------- |
| Web app             | http://localhost:5173      |
| API                 | http://localhost:3000      |
| API docs (Swagger)  | http://localhost:3000/docs |
| Mailpit (fake SMTP) | http://localhost:8025      |

## Demo walkthrough

| What to see               | Where / how                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live quote + coupon       | Catalog → add items → Cart → enter a seed email; totals update as you type. Add a coupon (e.g. `SOFA15` for Oliver).                                                                        |
| 10-minute expiry          | Place order → order page shows a countdown. Shorter: set `ORDER_PAYMENT_TIMEOUT_MINUTES=1` in `.env`, restart `pnpm dev`.                                                                   |
| Failed, then good payment | Order page → **Simulate declined card** (order stays pending) → **Pay £X** → confirmed.                                                                                                     |
| Confirmation email        | Mailpit at http://localhost:8025 (also in the top dev bar); the order page shows the email status and links to that customer's emails.                                                      |
| Email retries             | Set `EMAIL_FAILURE_RATE=0.7`, restart, pay an order, watch worker logs; failed after 8 attempts → `pnpm --filter @fena/worker emails:retry-failed`.                                         |
| Refund                    | Paid order → **Request full refund** → `refund_pending` → `refunded` after `REFUND_PROCESSING_DELAY_MS`; stock is returned; refund email in Mailpit.                                        |
| Order history             | Orders page, filtered by email; **Load more** for older orders, statuses refresh on their own.                                                                                              |
| Coupon edge cases         | Set `DEV_TOOLS_ENABLED=true` in `.env`, restart. Dev bar → **Test tools** (`/dev`): add a coupon for any customer, mark it used/expired or release it. Local dev only, never in production. |

## Seed data

| Customer        | Email                         | Country | Currency | Coupons                         | Why                                    |
| --------------- | ----------------------------- | ------- | -------- | ------------------------------- | -------------------------------------- |
| Oliver Bennett  | oliver.bennett@example.co.uk  | GB      | GBP      | `WELCOME10`, `SOFA15` (furn.)   | Happy path, category coupon            |
| Aoife Murphy    | aoife.murphy@example.ie       | IE      | EUR      | `TECH20` (electr.), `WELCOME10` | 23% VAT, same code as another customer |
| James Whitfield | james.whitfield@example.co.uk | GB      | EUR      | `SUMMER25` (expired)            | GB VAT with EUR prices, expired coupon |
| Siobhan O'Brien | siobhan.obrien@example.ie     | IE      | EUR      | `COMEBACK15`                    | Many abandoned orders                  |
| Emily Clarke    | emily.clarke@example.co.uk    | GB      | GBP      | none                            | New customer, no coupons               |

| Product                   | Notable because                                       |
| ------------------------- | ----------------------------------------------------- |
| Walnut Bookshelf          | GBP price only (EUR customers cannot buy it)          |
| Linen Armchair            | EUR price only                                        |
| 27" 4K Monitor            | Out of stock, no backorder                            |
| Smart Speaker             | Out of stock, backorder allowed (stock goes negative) |
| Limited Edition Turntable | One unit left: concurrency demo                       |
| Gift Wrapping             | No category: category coupons never apply             |

## Scripts

| Command                                          | Description                                     |
| ------------------------------------------------ | ----------------------------------------------- |
| `pnpm dev`                                       | API, worker and web app in watch mode           |
| `pnpm infra:up` / `down`                         | PostgreSQL, Redis and Mailpit                   |
| `pnpm db:migrate`                                | Applies pending migrations                      |
| `pnpm db:seed`                                   | Replaces all data with seed data                |
| `pnpm db:reset`                                  | Local only: drop, migrate and seed              |
| `pnpm db:generate`                               | Generates a migration from schema changes       |
| `pnpm --filter @fena/worker emails:retry-failed` | Re-queues permanently failed emails             |
| `pnpm scale:up` / `down`                         | Multi-instance mode in Docker (see below)       |
| `pnpm scale:seed`                                | Replaces all scale-stack data with seed data    |
| `pnpm test`                                      | All tests (DB and Redis tests start containers) |
| `pnpm check`                                     | Lint, format check, typecheck and tests         |

## Multi-instance mode

`pnpm scale:up` runs a separate `fena-scale` stack: a one-shot `migrate` service (migrations only), 2 API replicas behind nginx on http://localhost:8080, 2 workers, own Postgres/Redis, Mailpit UI on http://localhost:8026. It does not touch the dev stack ports. Seeding is destructive, so it is a separate step: run `pnpm scale:seed` once after the first `scale:up`.

- Every API response has an `x-instance-id` header; `curl -i localhost:8080/health` alternates between replicas.
- Workers share the queues and may retry jobs, so handlers tolerate repeated execution. The expiry sweeper uses one BullMQ job scheduler; the relay loop periodically restores it if Redis loses its data, without restarting workers. The outbox relay claims rows with a lease (`FOR UPDATE SKIP LOCKED`); fixed job ids suppress duplicate enqueueing while a job is retained.
- Stop one worker (`docker stop fena-scale-worker-1`) and the other keeps processing.

## Tests

| Area               | Scenarios                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pricing (`shared`) | GB 20% / IE 23% VAT, GB delivery in EUR, whole-order and category coupons, half-up rounding, missing price, totals = sum of lines                                                                                                                                                                                                                                                                                                                       |
| Orders API         | Quote has no side effects, stock reservation and rollback, backorder, last unit sold once under concurrent orders, coupon ownership/expiry/category/single use, 50 input lines per request, quantity limit after merging duplicate lines, cursor pagination, validation errors                                                                                                                                                                          |
| Payments API       | Success, failure then retry, payment after expiry, double payment                                                                                                                                                                                                                                                                                                                                                                                       |
| Refunds API        | Paid only, single refund under concurrent requests, 404s                                                                                                                                                                                                                                                                                                                                                                                                |
| Dev tools API      | Add coupon, duplicate code, used/expired/release, empty change rejected, off unless enabled                                                                                                                                                                                                                                                                                                                                                             |
| Worker             | Outbox relay (no duplicate jobs, backoff, lease instead of a held transaction, enqueue timeout, batch stops before the lease expires), expiry idempotency, refund returns stock once (also when completed concurrently), sweeper scheduler restored after Redis data loss without a worker restart, stuck refunds and lost email jobs recovered by the sweeper, emails not resent after `sent`, stable Message-ID on resend, retries, permanent failure |
| Checkout           | Real API → outbox relay → queue → worker → email (`sent`, captured message), and the same with an SMTP failure before the retry                                                                                                                                                                                                                                                                                                                         |
| Web                | Cart reducer, persistence and invalid stored data, quote errors, invalid email message, successful checkout, cart stops re-rendering once the quote settles, order summary, available actions, money format, quantity stepper, product card, category filter, orders Load more and polling, test tools page                                                                                                                                             |
| Seed data          | Matches source schemas, unique ids, emails and coupon codes                                                                                                                                                                                                                                                                                                                                                                                             |

API and worker tests run against real PostgreSQL and Redis (Testcontainers), because the important bugs are in transactions and races. Run `pnpm test` (Docker must be running) or `pnpm check`. GitHub Actions runs `pnpm check` on pull requests and pushes to `main`.

## AI usage

### Example prompts

#### 1. Concurrency and stock reservation

> Let's say we have one item left in stock and four customers try to order it at exactly the same time, hitting different API instances. Can we guarantee that only one order succeeds? Walk me through what happens at the database level and how we can test it.

#### 2. Outbox and failure recovery

> What happens if the simulated payment commits in PostgreSQL, but Redis is down or the API crashes before scheduling the confirmation email? I don't want the customer to lose their confirmation, and I don't want payment to depend on Redis being available. What if a queued email job later disappears?

#### 3. Scope and production readiness

> Are we overengineering this for a take-home assessment? Let's go through what's actually required, what makes sense to implement now, and what should be documented as a production requirement instead. Do we need an order_events table, idempotency keys, a version column and an open-order limit for this brief?

See [AI usage](docs/ai-usage.md) and the [illustrated PDF](docs/ai-usage.pdf) for the workflow, decisions and verification.

## Docs

- [Architecture](docs/architecture.md)
- [Decisions](docs/decisions.md)
- [Assumptions and limitations](docs/assumptions-and-limitations.md)
- [Production readiness](docs/production-readiness.md)
- [AI usage](docs/ai-usage.md) ([PDF with timeline and decisions](docs/ai-usage.pdf))
