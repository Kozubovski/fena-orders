# AI usage

A designed version with a timeline and decision cards: [ai-usage.pdf](ai-usage.pdf).

## Tools

- **Claude** (Anthropic) for planning, implementation and review.
- **Planning:** a Claude project conversation, working from the task PDF.
- **Implementation:** Claude Code on my laptop through Remote Control. It ran commands, tests, Docker and the browser locally.
- **Git:** no commits or other git writes by the AI. I reviewed every diff in GitHub Desktop and made each commit myself.
- **Rules given to the AI for every step:** minimal comments, English only, Node 24, simple idiomatic code, nothing beyond the PDF unless I asked for it.

## Analysis & planning

- First prompt: break the PDF into steps (skeleton, DB, pricing, API, payments/expiry, emails, refunds, web, docs). For each step, list the libraries and the reason for them before any code.
- The brief ships no seed data. I asked the recruiter instead of assuming; synthetic data was confirmed.
- I challenged scope: does every planned feature trace back to the brief? Four did not (an `order_events` table, idempotency keys, a version column and an open-order limit). They moved to [production readiness](production-readiness.md).

## Research

- Is pg-boss proven enough for heavy load across multiple instances? Compared it with BullMQ and current alternatives (Temporal, Inngest, Trigger.dev, RabbitMQ, Kafka, SQS); chose BullMQ + Redis with a transactional outbox (see [decisions](decisions.md)).
- Conditional UPDATEs vs row locks vs version columns for state transitions, and integer minor units with half-up rounding per line.

## Implementation

- The AI generated almost all of the code, one step at a time. I reviewed each step and committed it.
- Questions I raised, each answered from the code and tests:
  - One unit left, four customers order and pay at once: who gets it?
  - The customer pays and closes the browser: is anything lost?
  - The email provider is down and the customer is gone: what happens?
  - Does the cart reserve stock, or only order creation?
  - Why can an expired order show zero payment attempts?
  - Can coupons be bound to one customer, and does a refund return the coupon?
- My changes after seeing the running app:
  - Sent the first UI back as not credible enough: product illustrations, layout and empty states.
  - The payment panel did not make the order state obvious: redesigned.
  - A refund had no customer confirmation: refund email added.
  - A category filter, a UI quantity limit (the input accepted 500) and a dev-only coupon test panel, documented as never shipped to production.

## Example prompts

### 1. Concurrency and stock reservation

> Let's say we have one item left in stock and four customers try to order it at exactly the same time, hitting different API instances. Can we guarantee that only one order succeeds? Walk me through what happens at the database level and how we can test it.

### 2. Outbox and failure recovery

> What happens if the simulated payment commits in PostgreSQL, but Redis is down or the API crashes before scheduling the confirmation email? I don't want the customer to lose their confirmation, and I don't want payment to depend on Redis being available. What if a queued email job later disappears?

### 3. Scope and production readiness

> Are we overengineering this for a take-home assessment? Let's go through what's actually required, what makes sense to implement now, and what should be documented as a production requirement instead. Do we need an order_events table, idempotency keys, a version column and an open-order limit for this brief?

## Review

- After each step the AI checked the result against the PDF and listed the gaps. A final review from a clean clone checked that the README setup works and that docs match code.
- I reviewed the UI from screenshots and in the browser, and kept the docs to the essentials.
- Before submitting, I requested a second, independent AI review of the whole repo focused on edge cases and reliability. I checked each finding myself and had them all fixed with tests:
  - A crash after SMTP accepts an email resends it: delivery is documented as at-least-once and each email has a stable `Message-ID`.
  - The multi-instance `migrate` step also ran the destructive seed: seeding is now a separate `pnpm scale:seed`.
  - A refund whose job is lost stayed in `refund_pending`: the sweeper finishes it.
  - The orders list stopped at 20: keyset pagination with **Load more**.
  - Two cart lines of the same product could get past the 100 limit: the limit is checked after merging.
  - The cart re-rendered every 400 ms after the quote settled: the quote request is memoized.
  - The double refund test ran sequentially: it is now concurrent.
- A second pass of the same review, on resilience, found five more. I checked each and had them fixed with tests:
  - The outbox relay held a database transaction while waiting on Redis: it now claims rows with a short lease and enqueues outside the transaction, with a timeout.
  - An email whose job vanished stayed `pending` forever: the sweeper re-enqueues it.
  - A cart in `localStorage` with the wrong shape could crash the app: stored data is validated on load.
  - The orders list showed stale statuses: it refreshes while orders are still changing.
  - The email flow test replayed the payment in a helper: it now goes through the real API, plus a UI test for placing an order.

## Fixing

Bugs found while running and testing, fixed with AI help:

- nginx did not round-robin between API replicas until the upstream got a shared `zone`.
- A BullMQ custom job id cannot contain `:`, so job ids were changed.
- API test files ran in parallel and reseeded the same database, so they now run serially.
- The catalog quantity input accepted 500 (only the API rejected it); the UI now clamps to 1–100.

## Verification

- 177 automated tests. API and worker tests run against real Postgres and Redis (Testcontainers). They include race tests: the last unit is sold once, pay vs expiry, concurrent refund requests. One test runs the whole checkout through the real API (order → payment → outbox relay → queue → worker → `sent`), also with an SMTP failure in between.
- `pnpm check` (lint, format, typecheck, tests) after every step.
- Manual checks in the browser and Mailpit, with screenshots. Multi-instance mode was checked through the `x-instance-id` header and by stopping one worker.

## What AI did not decide

- Scope: I cut the extras back to the PDF and added only the refund email, the multi-instance mode and the dev tools on top.
- The queue choice requirement (heavy load, multiple instances), and asking the recruiter about the data instead of guessing.
- All commits, their order and messages, and when to publish the repo.
- What is good enough visually: I rejected the first UI and payment panel.
