# Fena Orders

Orders module for an e-commerce platform: order creation, simulated payments, automatic expiry, confirmation emails and refunds.

## Prerequisites

- Node.js 24 (`nvm use`)
- pnpm 10 (`corepack enable`)
- Docker with Docker Compose

## Quick start

```bash
cp .env.example .env
pnpm install
pnpm infra:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

| Service             | URL                        |
| ------------------- | -------------------------- |
| Web app             | http://localhost:5173      |
| API                 | http://localhost:3000      |
| API docs (Swagger)  | http://localhost:3000/docs |
| Mailpit (fake SMTP) | http://localhost:8025      |

## Scripts

| Command            | Description                                             |
| ------------------ | ------------------------------------------------------- |
| `pnpm dev`         | Runs API, worker and web app in watch mode              |
| `pnpm infra:up`    | Starts PostgreSQL, Redis and Mailpit                    |
| `pnpm db:generate` | Generates a migration from schema changes               |
| `pnpm db:migrate`  | Applies pending migrations                              |
| `pnpm db:seed`     | Replaces customers, coupons and products with seed data |
| `pnpm db:reset`    | Local only: drops the database, migrates and seeds      |
| `pnpm test`        | Runs all tests (API tests start PostgreSQL in Docker)   |
| `pnpm check`       | Lint, format check, typecheck and tests                 |
