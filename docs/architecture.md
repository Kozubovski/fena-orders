# Architecture

## Production target

```mermaid
flowchart LR
  user[Browser / SPA] --> lb[Load balancer]
  lb --> api1[API instance 1]
  lb --> apiN[API instance N]
  api1 & apiN --> pg[(Postgres primary)]
  pg -. replication .-> replica[(Read replica)]
  api1 & apiN -. reads .-> replica

  subgraph workers[Worker instances]
    relay[Outbox relay]
    ordersW[orders queue worker<br/>expiry, refunds, sweeper]
    emailsW[emails queue worker]
  end

  pg -- outbox rows --> relay
  relay --> redis[(Redis / BullMQ)]
  redis --> ordersW
  redis --> emailsW
  ordersW --> pg
  emailsW --> pg
  emailsW --> mail[Email provider]

  psp[Payment provider] -. webhook, future .-> lb
```

Local and `pnpm scale:up` run the same shape with nginx as LB, Mailpit as email provider, simulated payments and no replica.

## Components

| Component     | Responsibility                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------- |
| Web (React)   | Catalog, cart with live quote, order page with countdown and actions, order history                |
| API (Fastify) | Validation (zod), pricing, order/payment/refund transactions, writes outbox rows                   |
| Postgres      | Source of truth: orders, stock, coupons, payment attempts, outbox                                  |
| Outbox relay  | Claims due outbox rows with a 30 s lease (`SKIP LOCKED`), enqueues them outside any transaction    |
| orders queue  | Delayed `order.expire` per order, delayed `order.refund`, repeatable expiry sweeper                |
| emails queue  | Confirmation and refund emails, 8 attempts with exponential backoff, failed state for manual retry |
| Shared pkg    | Pricing engine, contracts and domain constants used by API, worker and web                         |

## Key flows

**Create order** (`POST /orders`)

1. Quote is recalculated on the server (prices, VAT by delivery country, coupon).
2. One transaction: conditional stock decrement per item, coupon reserved (`redeemed_at`), order + items inserted, outbox `order.expiry_scheduled`.
3. Any failed condition rolls back everything (409/422).

**Pay + email** (`POST /orders/:id/payments`)

1. Payment attempt recorded. Failure: order stays `pending` until expiry.
2. Success: conditional update `pending → paid` only if not expired; customer counter + outbox `order.confirmation_email` in the same transaction.
3. Relay enqueues the email job (job id = order id, no duplicates); worker sends (stable `Message-ID`, at-least-once) and marks `email_status = sent`.

**Expiry + sweeper**

1. Relay schedules a delayed `order.expire` job at `expires_at`.
2. Worker: conditional update `pending → expired/cancelled`, returns stock, releases coupon, increments abandoned counter.
3. Sweeper (every 60 s) expires anything overdue that missed its job, finishes refunds stuck in `refund_pending` for over 5 minutes (e.g. job attempts exhausted) and re-enqueues emails still `pending` 15 minutes after payment or refund whose job is gone. All paths are idempotent.
4. The worker's outbox relay loop checks the sweeper scheduler at startup and periodically (once per `EXPIRY_SWEEP_INTERVAL_MS`, subject to relay work and Redis availability). If Redis loses the scheduler, the loop recreates it without restarting the worker, even if the connection stays open. Existing schedules are left unchanged unless the configured interval changes; failed checks are retried on subsequent loop iterations. The check runs in the worker process, independently of BullMQ's scheduler.

**Order list** (`GET /orders`)

1. Newest first, keyset pagination on `(created_at, id)`: the response has `nextCursor` (the last order id), passed back as `?cursor=`. The Orders page shows **Load more** and refreshes every 5 s while a listed order is still changing.

**Refund** (`POST /orders/:id/refund`)

1. Conditional update `paid → refund_pending` + outbox `order.refund_requested`.
2. Worker completes after `REFUND_PROCESSING_DELAY_MS`: `refunded`, stock returned once, outbox `order.refund_email`. Coupon stays used.
3. Relay enqueues `order.refund-email` on the emails queue; worker sends it (same retries) and sets `refund_email_status`.

## Status

| Area                  | Implemented                           | Simulated                 | Needed for production                       |
| --------------------- | ------------------------------------- | ------------------------- | ------------------------------------------- |
| Pricing, VAT, coupons | Yes                                   |                           | Tax rules per product type, multi-currency  |
| Stock reservation     | Yes, conditional updates              |                           | Warehouse integration                       |
| Payments              | State machine, attempts               | Outcome chosen in UI      | PSP integration, webhooks, idempotency keys |
| Expiry                | Delayed jobs + sweeper                |                           |                                             |
| Emails                | Outbox, queue, retries                | Mailpit, failure rate     | Real provider, templates, bounce handling   |
| Refunds               | Async state machine                   | Delay instead of PSP call | PSP refund API, partial refunds             |
| Scaling               | Stateless API, N workers (`scale:up`) | nginx locally             | Managed LB, autoscaling, read replica       |
| Dev tools             | `/dev` coupon panel, dev bar          | Local only                | Not deployed; admin panel with auth instead |
| Auth                  |                                       | Email as identity         | Customer auth, admin roles                  |
