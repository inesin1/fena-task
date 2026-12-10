# Fena Orders Assessment

An Orders module for an existing e-commerce system. Customers browse products, apply a coupon, review a server-calculated order, simulate payments, receive an asynchronous confirmation email and request full refunds. Unpaid orders expire after 10 minutes without any browser activity.

- [Domain model](docs/DOMAIN_MODEL.md): entities, statuses, transitions, calculation rules and assumptions.
- [Implementation plan](PLAN.md): phases, decisions and their status.

## Contents

- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Database commands](#database-commands)
- [Tests](#tests)
- [Using the application](#using-the-application)
- [API](#api)
- [Project structure](#project-structure)
- [Architecture](#architecture)
- [Key decisions](#key-decisions)
- [Assumptions](#assumptions)
- [Known limitations](#known-limitations)
- [Production readiness](#production-readiness)
- [AI-assisted development](#ai-assisted-development)

## Quick start

Requirements: Node.js 20.19+, 22.12+ or 24+, npm 10+, and Docker (or a local PostgreSQL 17).

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

- Web application: `http://localhost:5173`
- API: `http://localhost:3001`

`npm run dev` runs the background workers inside the API process. To run them as a separate process, set `RUN_WORKERS=false` for the API and start `npm run dev:worker -w @fena/api` (or `start:worker` after a build).

```text
apps/
  api/       Express, TypeScript, Prisma, background workers
  web/       React, TypeScript, Vite
packages/
  shared/    API types shared by the API and the web application
docs/        Domain model
e2e/         Playwright end-to-end tests
```

## Environment variables

All variables live in the root `.env`. `.env.example` contains working local defaults.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | required | PostgreSQL connection string for the API and Prisma. |
| `API_PORT` | `3001` | API port. |
| `WEB_ORIGIN` | `http://localhost:5173` | Origin allowed by CORS. |
| `VITE_API_URL` | `http://localhost:3001` | API base URL used by the web application. |
| `RUN_WORKERS` | `true` | Set to `false` to run the API without the background workers. |
| `EXPIRATION_INTERVAL_MS` | `5000` | Delay between expiration scans. |
| `NOTIFICATION_INTERVAL_MS` | `5000` | Delay between email outbox scans. |
| `EMAIL_FAILURE_MODE` | `success` | Simulated email result: `success`, `temporary` or `permanent`. |
| `FENA_TEST_DATABASE_URL` | unset | Enables the PostgreSQL integration tests. |

## Database commands

```bash
npm run db:generate   # generate the Prisma client
npm run db:migrate    # apply migrations
npm run db:seed       # add sample customers, coupons and products
npm run db:studio     # inspect data, including the Notification outbox
```

The seed adds missing sample records and preserves existing orders, stock and edits. Reset the Docker volume (`docker compose down -v`) to start from clean stock.

## Tests

```bash
npm test                 # API and web unit tests
npm run test:e2e:install # once: download Chromium for Playwright
npm run test:e2e         # end-to-end lifecycle on desktop and mobile viewports
```

The PostgreSQL integration tests are skipped unless `FENA_TEST_DATABASE_URL` points to a migrated database. Each suite creates and removes its own customer and products, so the local development database can be used:

```bash
FENA_TEST_DATABASE_URL="postgresql://fena:fena@localhost:5432/fena_orders?schema=public" npm test
```

End-to-end tests need a migrated and seeded database. Playwright starts the API and web servers, or reuses running ones.

| Layer | Tool | What it covers |
|---|---|---|
| Unit | Vitest | Discount and VAT rounding, line allocation, GB and IE VAT, coupon eligibility, quantity and stock validation, email content, retry delays. |
| Integration | Vitest + PostgreSQL | Concurrent payments and refunds, idempotent order creation, coupon ownership and expiry, oversell prevention, stock checks under row locks, backorders, expiration and stock release, email retries and failures, immutable snapshots, customer counters. |
| UI | React Testing Library | Checkout preview and order creation, coupon apply, rejection and category hold, actions available for each order status. |
| End-to-end | Playwright | Create, review totals, pay and refund an order on desktop and mobile. |

State transitions are tested against PostgreSQL rather than mocks because their guarantees come from row locks and conditional writes.

## Using the application

| Customer | Country | Currency | Coupons |
|---|---|---|---|
| `alice@example.com` | GB | GBP | `FURNITURE10` (10% furniture), `EXPIRED5` (expired) |
| `sean@example.com` | IE | EUR | `ALL15` (15% on everything) |

The 27-inch Monitor allows backorders. The other products have limited stock.

1. Enter a customer email and continue. Checkout and order history open for that customer, with prices in the customer's currency.
2. Add products and optionally apply a coupon. The coupon is checked on its own, so an invalid code does not block the order. A category coupon only counts once the cart has a matching item. The preview shows the subtotal, discount, VAT and total calculated by the API.
3. Create the order. It stays `pending` for 10 minutes.
4. Simulate a failed payment (the order stays pending) or a successful one (the order becomes `paid` and a confirmation email is queued).
5. Refund a paid order in full.

The API log prints each simulated confirmation email with its order lines, discount, VAT and total. Set `EMAIL_FAILURE_MODE=temporary` to watch retries in the `Notification` table.

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness check. |
| `GET` | `/products` | Product catalog. |
| `GET` | `/customers?email=` | Customer lookup. |
| `POST` | `/coupons/validate` | Check that a coupon belongs to the customer and is active. Returns its percentage and category. |
| `POST` | `/orders/preview` | Validate and calculate an order without saving it. |
| `POST` | `/orders` | Create an order, reserve stock and start the 10-minute payment window. |
| `GET` | `/orders?page=&limit=&customerEmail=&status=&paymentStatus=` | Paginated order list. |
| `GET` | `/orders/:id` | Order details with payment attempts and refund. |
| `POST` | `/orders/:id/payments` | Simulate a payment: `{ "simulatedResult": "success" \| "failure" }`. |
| `POST` | `/orders/:id/refunds` | Full refund. The body must be empty. |

Errors use one shape: `{ "error": { "code": "INVALID_COUPON", "message": "..." } }`. Status codes: 400 for invalid input, 404 for unknown resources, 409 for state and business conflicts, 422 for orders that cannot be calculated.

Order, payment and refund requests return 201 for a new operation and 200 for a replay. Order and payment requests may send an `Idempotency-Key` header. Repeating an order request with the same key returns the original order. Repeating a payment with the same key and result replays the stored attempt, and reusing the key with a different result returns 409. A failed payment for an already paid order also returns 409. The web application sends a new key for each click and reuses it for automatic retries.

## Project structure

```
apps/api/src/
  http/            Express app, routes, error mapping, PostgreSQL test fixture
  orders/          Order creation, coupons, pricing, payment, refund and expiration
  notifications/   Outbox delivery and the simulated email provider
apps/web/src/
  api/             HTTP client and typed endpoints
  features/
    customer/      Sign-in by email and the customer bar
    checkout/      Product catalog, coupon field, preview and order creation
    orders/        Order history and the order details dialog
  components/      Shared UI: badges, errors, order lines and totals
  lib/             Money and date formatting
  styles/          Base styles; each feature imports its own stylesheet
  test/            Test setup, fetch mock and factories
packages/shared/   Types shared by the API and the web app
e2e/               Playwright lifecycle test
```

Tests sit next to the code they cover. Prettier formats the repository: `npm run format` writes changes and `npm run format:check` verifies them.

## Architecture

### Local implementation

```mermaid
flowchart LR
  Browser["Browser<br/>React SPA"] -->|REST/JSON| API
  subgraph Process["API process (Node.js), or a separate worker process"]
    API["Express API"]
    Expiration["Expiration worker"]
    Notifications["Notification worker"]
  end
  API -->|transactions| DB[("PostgreSQL<br/>orders, payments, refunds,<br/>notification outbox")]
  Expiration -->|"scan overdue orders<br/>FOR UPDATE SKIP LOCKED"| DB
  Notifications -->|"claim outbox rows<br/>with a 60 s lease"| DB
  Notifications --> Email["Simulated email provider"]
```

- **Order creation** validates the customer, products, stock and coupon, freezes prices, discounts and VAT in an order snapshot, and reserves stock in one transaction.
- **Payment** locks the order, records the attempt and, on success, marks the order paid and inserts a confirmation row into the outbox in the same transaction. The endpoint does not wait for email delivery.
- **Expiration worker** scans orders past `expiresAt` in batches of 100 and returns their reserved stock. Payment and expiration both condition their writes on the order state and the deadline, so only one of them can win.
- **Notification worker** claims an outbox row, sends the email from the order snapshot and records the result. Temporary failures retry up to five times with exponential backoff from 30 seconds. Permanent failures are recorded as `failed`. Email failures never change the order.
- **Refund** locks the order and moves it from `paid` to `refunded` with a refund record in one transaction.

| Component | Local status |
|---|---|
| REST API, validation, order, payment and refund logic | Implemented |
| PostgreSQL with constraints, migrations and seed | Implemented |
| Expiration scheduler | Implemented as a polling worker, in the API process or separately (`src/worker.ts`) |
| Durable email outbox with retries and leases | Implemented in PostgreSQL |
| Payment provider | Simulated by the request body |
| Email provider | Simulated, with configurable failures |
| Refund processing | Simulated as an immediate success |
| Load balancer, message queue, dead-letter queue, secrets manager, monitoring | Production only |

### Production architecture

```mermaid
flowchart LR
  Browser["Browser"] --> CDN["CDN<br/>static React build"]
  Browser -->|HTTPS| LB["Load balancer"]
  LB --> API1["API instance"]
  LB --> API2["API instance"]
  API1 & API2 -->|transactions| DB[("Managed PostgreSQL<br/>primary + replica")]
  PSP["Payment provider"] -->|webhooks| LB
  API1 & API2 -->|create payment| PSP
  Scheduler["Scheduler"] -->|trigger expiration sweep| Workers
  Relay["Outbox relay"] -->|read new outbox rows| DB
  Relay -->|publish| Queue[["Message queue"]]
  Queue --> Workers["Worker service<br/>expiration + email"]
  Workers -->|state updates| DB
  Workers -->|send| ESP["Email provider"]
  Queue -.->|retries exhausted| DLQ[["Dead-letter queue"]]
  Secrets["Secrets manager"] -.-> API1 & API2 & Workers
  API1 & API2 & Workers -.-> Obs["Logs, metrics,<br/>traces, alerts"]
```

| Component | Responsibility |
|---|---|
| CDN | Serves the static web build. |
| Load balancer | TLS termination, health checks and traffic distribution across stateless API instances. |
| API instances | Validation and transactional order operations. They scale horizontally and keep no state between requests. |
| Managed PostgreSQL | Source of truth with high availability, backups, point-in-time recovery and connection pooling. A replica can later serve order lists. |
| Outbox relay | Publishes committed outbox rows to the queue, so payment never depends on queue availability. |
| Message queue | Decouples email delivery from API traffic and buffers spikes. |
| Worker service | Runs expiration sweeps and email delivery separately from the API, so each workload scales on its own. |
| Scheduler | Triggers expiration sweeps. Duplicate triggers are harmless because expiration uses conditional writes and `SKIP LOCKED`. |
| Dead-letter queue | Keeps emails that exhausted retries for inspection and replay. |
| Payment and email providers | Real integrations behind the existing provider interfaces. The notification ID is the provider idempotency key. |
| Secrets manager | Database credentials and provider keys. |
| Observability | Structured logs with request IDs, metrics, traces and alerts. |

## Key decisions

- **PostgreSQL** for transactions, row locks, `SKIP LOCKED` work queues and constraints such as one successful payment per order. Order consistency matters more here than schema flexibility.
- **Prisma** for a typed schema and migrations. Raw SQL is used where locking semantics must be explicit.
- **Express and Zod** keep the HTTP layer small. Business rules live in `apps/api/src/orders`, outside the routes.
- **Integer minor units** with half-up rounding. Discounts and VAT are allocated to lines by largest remainder, so line amounts always add up to order totals.
- **Immutable snapshots.** Prices, coupon, VAT amounts and the VAT rate are copied into the order at creation, so later product or rate changes do not change orders or confirmation emails.
- **Stock is reserved at order creation** under row locks, in product ID order to avoid deadlocks. A paid order can never fail for lack of stock. Each line records how many units it took from stock, and expiration returns exactly that amount, including the in-stock part of a backorder.
- **Server-side preview.** `POST /orders/preview` runs the same validation and calculation as creation without saving anything. The UI never duplicates pricing rules.
- **Transactional outbox in PostgreSQL** instead of a broker locally. The confirmation row commits atomically with the payment, so there is no dual write and no lost email.
- **At-least-once email delivery** with leases. A crashed worker's claim is recovered after 60 seconds, so the provider must deduplicate by notification ID.
- **Polling workers** locally. They survive restarts because all state is in the database, they are safe to run in several instances, and they can run in the API process or as a separate worker process.
- **TanStack Query** in the web application for caching, polling of pending orders and retries. It does not retry client errors.
- **npm workspaces** with a shared types package to keep API and UI contracts in sync without a code generator.

## Assumptions

The full list is in the [domain model](docs/DOMAIN_MODEL.md#assumptions). The main ones:

- VAT is 20% in GB and 23% in IE. Prices exclude VAT.
- An order uses the customer's delivery country and currency.
- A coupon belongs to one customer and must not be expired. A category coupon discounts only matching items and needs at least one of them in the order. Unknown, foreign and expired codes return the same error, so other customers' codes cannot be probed.
- Products that allow backorders consume available stock first and never push stock below zero.
- An order expires 10 minutes after creation. Failed attempts can be retried until then.
- Only full refunds of paid orders are supported. A refund does not restore stock: it returns money, not goods, and restocking belongs to a returns flow.
- Successful payment increments the customer's `completedOrdersCount`, expiration increments `abandonedOrdersCount`, and a refund decrements `completedOrdersCount`.

## Known limitations

- No authentication: anyone who knows an email or order ID can view and act on orders.
- Payment, refund and email providers are simulated.
- Stock is not restored after refunds. That needs an agreed returns policy.
- The web application polls for status changes instead of receiving pushes.
- Notification delivery status is not exposed through the API. It can be inspected with `npm run db:studio`.
- No delivery charges, tax exemptions or currency conversion.

## Production readiness

Before a production launch:

1. **Security:** customer authentication and authorization on every order endpoint, rate limiting, HTTPS only, a strict CORS origin and dependency scanning.
2. **Process split:** deploy the existing worker entrypoint separately with `RUN_WORKERS=false` on the API. Trigger expiration from a scheduler and move email delivery to a queue fed by an outbox relay, with a dead-letter queue.
3. **Real providers:** a payment provider with webhooks, signature verification and reconciliation, and an email provider using the notification ID for deduplication.
4. **Database:** managed PostgreSQL with high availability, backups, point-in-time recovery and a connection pooler. Run `prisma migrate deploy` as a separate release step with backward-compatible migrations.
5. **Observability:** structured JSON logs with request IDs, metrics and alerts for API latency and errors, overdue pending orders, outbox lag, failed notifications and dead-letter queue size, plus distributed tracing.
6. **Delivery:** container images, a CI pipeline (type checks, unit, PostgreSQL integration and end-to-end tests), rolling deployments with readiness checks and graceful shutdown (already handled on `SIGTERM`).
7. **Configuration:** secrets from a secrets manager instead of `.env`, and per-environment configuration.
8. **Business rules to confirm:** restocking after refunds, refund processing time, and retention of customer data and email history.

## AI-assisted development

AI (Claude Code) was used as a pair engineer throughout. It read the assessment and the codebase, proposed plans, implemented changes, ran tests and the application, and checked its own work. Decisions with business impact stayed with me. `PLAN.md` is the shared plan that the AI updated after each phase.

Representative interactions (prompts translated from Russian):

- **Planning before coding.** Prompt: *"Execute phase 9 of the plan."* Before writing the frontend, the AI checked the API and found there was no way to show totals before creating an order. It offered three options: a preview endpoint, treating a created pending order as the preview, or calculating on the client. It recommended the preview endpoint because it keeps pricing rules on the server and does not reserve stock or start the payment timer. I agreed, and the creation logic was split into a shared `prepareOrder` step.
- **Reviewing against the requirements.** Prompt: *"Regarding refunds, check what the assessment requires. If it doesn't match, fix it right away."* The AI compared section 7.4 of the assessment with the implementation, confirmed the refund rules, and found that the effect of a refund on stock was not documented. It recorded the assumption with its reasoning. It also noticed that the customer's `completedOrdersCount` and `abandonedOrdersCount` were never updated. I asked for that to be implemented.
- **Validating instead of trusting.** A browser smoke test of the checkout failed once. Instead of rerunning it, the AI found in the Vite log that its own edit to `index.html` had reloaded the page during the test, then confirmed with three clean runs. For new tests it temporarily broke the code under test, for example by skipping the stock-update check, to prove the tests fail. While writing the rollback test it found that a `FOR UPDATE` lock blocked the foreign-key check earlier than intended and switched to `FOR NO KEY UPDATE` to reproduce the real race.

## Public content language

All public documentation, code comments and AI interaction summaries in this repository are written in English.
