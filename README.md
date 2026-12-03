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
pnpm dev
```

| Service             | URL                   |
| ------------------- | --------------------- |
| Web app             | http://localhost:5173 |
| API                 | http://localhost:3000 |
| Mailpit (fake SMTP) | http://localhost:8025 |

## Scripts

| Command         | Description                                |
| --------------- | ------------------------------------------ |
| `pnpm dev`      | Runs API, worker and web app in watch mode |
| `pnpm infra:up` | Starts PostgreSQL, Redis and Mailpit       |
| `pnpm test`     | Runs all tests                             |
| `pnpm check`    | Lint, format check, typecheck and tests    |
