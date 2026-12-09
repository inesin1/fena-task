# Fena Orders Assessment

## Status

Phases 1 through 6 are complete:

- domain model documented;
- npm monorepository created;
- Express API package created;
- React/Vite web package created;
- shared TypeScript package created;
- Prisma and PostgreSQL foundation created;
- Docker Compose configuration created.

The [REST API](PLAN.md#phase-5-backend-api) supports order creation, simulated payments and full refunds. Routes and request validation live in `apps/api/src/api`. Transactional order operations live in `apps/api/src/orders`.

The API starts a background worker that expires unpaid orders after their 10-minute payment window. It checks for overdue orders on startup and waits 5 seconds between scans by default. Set `EXPIRATION_INTERVAL_MS` to a positive integer to adjust the interval.

Payment and refund endpoints return HTTP 201 for a new operation and HTTP 200 for a replay. To retry a payment request safely after a network error, send the same `Idempotency-Key` and simulated result. A key can contain up to 128 letters, digits or `.`, `_`, `:`, `-` characters. Reusing an attempt's key with a different result returns HTTP 409. To simulate a new attempt after a failure, use a fresh key.

## Monorepository structure

```text
apps/
  api/       Express, TypeScript and Prisma
  web/       React, TypeScript and Vite
packages/
  shared/    Shared public types
docs/
```

## Requirements

- Node.js 20.19+ (20.x), 22.12+ (22.x), or 24+;
- npm 10 or newer;
- Docker Desktop or a local PostgreSQL 17 instance.

## Local setup

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

The web application will be available at `http://localhost:5173`.

The API will be available at `http://localhost:3001`.

## Database commands

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:studio
```

The seed includes:

- `alice@example.com`, GB/GBP;
- `sean@example.com`, IE/EUR;
- furniture and electronics products;
- valid and expired coupon examples.

Running the seed more than once adds missing sample records and preserves existing orders, stock and edits to sample records.

Docker is required for the PostgreSQL container. If Docker is unavailable, configure `DATABASE_URL` for a local PostgreSQL instance.

## Build and test

```bash
npm run build
npm test
```

To run the PostgreSQL integration tests, apply migrations to a disposable database and run `npm test` with `FENA_TEST_DATABASE_URL` pointing to that database.

## Public content language

All public documentation, code comments and AI interaction summaries in this repository must be written in English.
