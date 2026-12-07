# Decisions

## 1. Monorepo (pnpm workspaces)

- Context: API, worker and web share pricing rules and request contracts.
- Decision: one repo, `apps/*` + `packages/{shared,db}`, TS sources imported directly (no build step).
- Why: one pricing engine for quote, order and UI; one `pnpm check`.
- Trade-off: tooling must support workspaces; no independent versioning.

## 2. Fastify + zod

- Context: need input validation, typed handlers and API docs quickly.
- Decision: Fastify with `fastify-type-provider-zod`; schemas shared from `@fena/shared`.
- Why: one schema gives validation, TS types and Swagger; Fastify is fast with built-in pino logging.
- Trade-off: smaller ecosystem than Express; zod v4 provider is young.

## 3. PostgreSQL + Drizzle

- Context: money, stock and coupons need transactions and constraints.
- Decision: Postgres with Drizzle ORM and SQL migrations.
- Why: real ACID transactions, `SKIP LOCKED`, enums; Drizzle stays close to SQL and is fully typed.
- Trade-off: Drizzle is less mature than Prisma; complex queries still need `sql` fragments.

## 4. BullMQ + Redis (vs pg-boss)

- Context: delayed expiry per order, retries for emails, must work with many instances under heavy load.
- Decision: BullMQ on Redis, separate `orders` and `emails` queues.
- Why: delayed jobs and job schedulers built in, dedupe by job id, keeps queue load off Postgres, queues scale and fail independently.
- Trade-off: one more infra component; Redis must be persistent (`appendonly`, `noeviction`). pg-boss would be simpler for low volume.

## 5. Transactional outbox

- Context: writing to Postgres and Redis is not atomic; a crash between them loses or duplicates jobs.
- Decision: API writes an outbox row in the business transaction; worker relay turns it into a job.
- Why: no lost emails/expiries; relay is safe with many workers: it claims rows with a short lease (`FOR UPDATE SKIP LOCKED` in one statement), enqueues outside any transaction with a timeout, and job ids make a repeat harmless. A relay stops a batch before its lease runs out, so another relay rarely takes over a message still in progress; it can still happen (a timeout does not cancel the Redis call, the DB write may lag), and the job id absorbs the duplicate. A crashed relay's rows come back when the lease expires.
- Trade-off: small delay (poll interval), outbox table needs cleanup.

## 6. Conditional UPDATEs instead of locks or version columns

- Context: concurrent orders on the last unit, double pay, pay vs expiry races.
- Decision: state changes are `UPDATE … WHERE <expected state> RETURNING`; no row returned = conflict. Only a failed payment attempt takes a short row lock.
- Why: atomic in one statement, no lock management, idempotent workers.
- Trade-off: every transition must encode its preconditions; harder to report the exact reason.

## 7. Integer minor units, half-up per line

- Context: GBP/EUR, VAT 20%/23%, percentage coupons.
- Decision: store and calculate in integer minor units; discount and VAT rounded half-up per line; totals = sum of lines.
- Why: no float errors; lines always add up to the total shown in UI, email and DB.
- Trade-off: may differ by 1 minor unit from rounding on the order total.

## 8. Polling instead of WebSockets

- Context: UI needs to see async changes (email sent, refund done, expiry).
- Decision: React Query polls the order every 2 s while it is settling, and the orders list every 5 s while any listed order is (plus on window focus).
- Why: stateless API, works behind any LB, no extra infra.
- Trade-off: up to 2–5 s latency and some extra requests; SSE/WebSockets for scale.
