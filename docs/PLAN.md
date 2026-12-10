# Implementation Plan

## Project context

This repository contains the implementation of the Orders module for the Fena full-stack engineering assessment.

The solution must demonstrate:

- analysis of incomplete business requirements;
- clear technical decisions and assumptions;
- maintainable full-stack implementation;
- reliable order, payment and refund state handling;
- asynchronous confirmation email processing;
- automated testing;
- practical setup and architecture documentation.

## Technology choices

- Backend: Node.js, TypeScript and Express.
- Frontend: React, TypeScript and Vite.
- Database: PostgreSQL.
- ORM: Prisma.
- Local infrastructure: Docker Compose.
- Shared code: npm workspace package with common public types.
- Testing: Vitest for backend, React Testing Library for UI and Playwright for critical flows.

Production components may differ from the local implementation. They must be described explicitly in the architecture documentation.

## Target monorepository

```text
apps/
  api/
  web/
packages/
  shared/
docs/
```

## Phase 1: Domain analysis and data model

**Status:** Completed.

### Deliverables

- Domain entities and ownership boundaries.
- Order, payment and refund statuses.
- Allowed state transitions.
- Monetary calculation rules.
- VAT and coupon rules.
- Stock assumptions.
- Payment expiration behavior.
- Known limitations.

See [Domain Model](DOMAIN_MODEL.md).

### Accepted assumptions

- GB VAT is 20%.
- IE VAT is 23%.
- Delivery is supported only for GB and IE.
- A customer order uses the customer's configured currency.
- GB customers use GBP and IE customers use EUR.
- A coupon must belong to the customer and must not be expired.
- A coupon without a category applies to all items.
- A category coupon discounts matching items in mixed orders and requires at least one match.
- Prices are stored and calculated in integer minor units.
- VAT and discount snapshots are fixed when an order is created.
- Partial refunds are out of scope.
- Refund is available only for a paid order.
- A refund does not restore stock; restocking requires a returns flow.
- Successful payment increments `completedOrdersCount`, expiration increments `abandonedOrdersCount` and a refund decrements `completedOrdersCount`.
- An unpaid order expires 10 minutes after creation.

## Phase 2: Monorepository foundation

**Status:** Completed.

### Deliverables

- npm workspace configuration.
- Express API package.
- React/Vite web package.
- Shared TypeScript package.
- PostgreSQL Docker Compose configuration.
- Prisma schema for customers, coupons and products.
- Initial database migration and seed data.
- Local environment template.
- Root build and test scripts.

### Setup

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

## Phase 3: Order and inventory model

**Status:** Completed. The database model is implemented in [schema.prisma](../apps/api/prisma/schema.prisma).

### Deliverables

- Prisma models for orders, order items and refunds.
- Payment model and allowed payment statuses.
- Email outbox or notification model.
- Atomic stock validation and updates.
- Database constraints for state uniqueness and idempotency.
- Immutable order snapshots.

### State model

```text
Order:
pending -> paid
pending -> expired
paid -> refunded

Order payment status:
pending -> succeeded
pending -> expired

Payment attempt:
pending -> succeeded
pending -> failed
pending -> expired

Refund:
pending -> succeeded
```

Duplicate transitions must be rejected or made idempotent. Each order can have at most one successful attempt and one confirmation notification.

## Phase 4: Order calculation and creation

**Status:** Completed. Calculation and creation logic are implemented in [src/orders/](../apps/api/src/orders/).

### Calculation rules

```text
subtotalMinor = sum(unitPriceMinor * quantity)
eligibleSubtotalMinor = sum(unitPriceMinor * quantity for coupon-eligible items)
discountMinor = round(eligibleSubtotalMinor * couponPercentage / 100)
netMinor = subtotalMinor - discountMinor
vatMinor = round(netMinor * vatRateBasisPoints / 10000)
totalMinor = netMinor + vatMinor
```

Use integer minor units and round percentage calculations half up. Allocate discounts to eligible items and VAT to net line amounts by largest remainder, using input order to break ties.

### Creation transaction

1. Find the customer by email.
2. Validate country and currency.
3. Require at least one item and validate products and quantities.
4. Validate stock.
5. Validate the coupon.
6. Calculate and freeze order amounts.
7. Create the order and order items.
8. Update stock atomically in product ID order, consuming available stock for items that allow backorders.
9. Set `expiresAt` to 10 minutes after creation.

Every operation must roll back on validation or persistence failure.

## Phase 5: Backend API

**Status:** Completed. [src/http/](../apps/api/src/http/) handles HTTP routing and validation. [src/orders/](../apps/api/src/orders/) owns transactional order creation, payment and refunds. Payment requests can expire overdue orders. Scheduled expiration and notification delivery are covered in phases 6 and 7.

Minimum endpoints:

- `GET /health`
- `GET /products`
- `GET /customers?email=...`
- `POST /coupons/validate`
- `POST /orders/preview`
- `POST /orders`
- `GET /orders`
- `GET /orders/:id`
- `POST /orders/:id/payments`
- `POST /orders/:id/refunds`

API behavior must include:

- schema validation;
- consistent JSON error responses;
- appropriate 400, 404, 409 and 422 statuses;
- transactional mutations;
- idempotent payment and refund operations, with an optional `Idempotency-Key` header for replaying failed attempts;
- pagination for order lists.

## Phase 6: Payment and expiration

**Status:** Completed. The API starts an [expiration worker](../apps/api/src/orders/expire-orders.ts) that scans overdue orders at startup and after each polling interval.

### Payment

- A pending order may receive a simulated successful or failed payment attempt.
- Successful payment sets the attempt and `order.paymentStatus` to `succeeded` and `order.status` to `paid` atomically.
- A failure sets only the attempt to `failed`. The order and its payment status stay `pending`.
- Payment attempts, including retries, are allowed only before `expiresAt`.

### Expiration

The expiration worker must update an order only when:

```text
order.status == pending
order.paymentStatus == pending
currentTime >= order.expiresAt
```

Set both order statuses to `expired` atomically, and expire any pending attempt in the same transaction. Preserve failed attempts in the history. Payment and expiration must use conditional writes so concurrent operations yield one transition. The worker must run independently of browser activity.

The local implementation uses a polling scheduler with batches of up to 100 orders, running in the API process or in a separate worker process. Scans skip rows locked by another transaction and pick them up on a later pass if they are still eligible.

## Phase 7: Asynchronous confirmation email

**Status:** Completed. The API starts a [notification worker](../apps/api/src/notifications/deliver-notifications.ts) that uses the PostgreSQL outbox and a simulated email provider.

- Successful payment creates one durable confirmation task in the payment transaction.
- The payment endpoint must not wait for email delivery.
- Email delivery failure must not change payment or order status.
- Temporary failures must support retry with backoff.
- Permanent failures must be recorded as failed notifications.
- The email uses the immutable order snapshot even if the order is later refunded.
- Workers claim a notification for 60 seconds and recover it after a crash. Temporary failures retry up to five attempts with exponential backoff starting at 30 seconds. An expired claim can be replayed, so a real provider must use the notification ID to deduplicate delivery.

## Phase 8: Refund

**Status:** Completed. [Full refunds](../apps/api/src/orders/refund-order.ts) are simulated as a single transaction and can be replayed safely.

- Full refund is available only for paid orders.
- Processing is simulated locally.
- Refund and order status updates must be atomic.
- A second refund must be rejected or remain idempotent.
- The endpoint accepts an empty request body. Requests that specify a partial amount return HTTP 400.

## Phase 9: Frontend

**Status:** Completed. The [web application](../apps/web/src/) uses TanStack Query for server state. Totals come from `POST /orders/preview`, which runs the creation validation and calculation without persisting the order.

Implement a responsive single-page experience containing:

- product catalog;
- email and coupon inputs;
- quantity selection;
- order preview with subtotal, discount, VAT and total;
- payment success/failure simulation;
- order list and details with the current order status and payment status;
- available payment and refund actions;
- loading and error states.

## Phase 10: Automated tests

**Status:** Completed. Payment and refund state rules, including duplicate payments, invalid refund states and duplicate refunds, are tested against PostgreSQL with concurrent requests rather than with mocks, because their guarantees depend on row locks and conditional writes. Web tests use React Testing Library with a mocked `fetch`. The Playwright suite runs the lifecycle at desktop and mobile viewports.

### Backend unit tests

- unknown customer email;
- insufficient stock;
- empty cart;
- invalid quantity;
- GB VAT;
- IE VAT;
- expired coupon;
- category-specific coupon in a mixed cart and in a cart with no matching items;
- discount calculation;
- VAT calculation;
- line allocation with a zero-price item;
- duplicate payment;
- invalid refund state;
- duplicate refund.

### Integration tests

- transaction rollback on order creation failure;
- backorders consume available stock without making it negative;
- concurrent orders cannot oversell regular items;
- atomic payment state transition;
- payment failure leaves order pending;
- expiration after 10 minutes;
- expiration after a failed attempt without a retry;
- paid order not expiring;
- email failure does not change payment status;
- temporary email retry;
- order snapshot remains immutable.

### End-to-end tests

- create an order;
- review the calculated totals;
- complete successful payment;
- confirm paid status;
- complete full refund;
- confirm refunded status.

## Phase 11: Architecture documentation

**Status:** Completed. The [README](../README.md) covers setup, configuration, tests, the local and production architecture, decisions, assumptions, limitations, production readiness and AI-assisted development.

The final README must contain:

- setup instructions;
- environment variables;
- database commands;
- test commands;
- assumptions;
- limitations;
- key architecture decisions and reasons for the technology choices;
- implemented local components;
- simulated components;
- production-only components;
- Mermaid architecture diagram;
- AI-assisted development summary with a few representative prompts, excerpts or links where possible.

The production architecture should cover:

- separate API and worker processes;
- load balancing;
- managed PostgreSQL;
- queue and scheduler;
- email provider abstraction;
- retry and dead-letter handling;
- durable outbox;
- logging and monitoring;
- secrets management;
- deployment and scaling considerations.

## Phase 12: Review follow-up

**Status:** Completed.

- Expiration returns reserved stock. Each order item records `reservedQuantity`, so backorders return only what they took.
- The VAT rate is part of the order snapshot, and the UI no longer hardcodes it.
- The confirmation email is rendered from the snapshot with lines, discount, VAT and total.
- Workers can run as a separate process (`src/worker.ts`, `RUN_WORKERS=false`).
- `POST /orders` accepts an `Idempotency-Key`. A failed payment for a paid order returns 409.
- ESLint with type-aware rules and a `typecheck` script cover every package, including tests.

## Definition of done

The assessment is complete when:

- a customer can create an order using existing data;
- subtotal, discount, VAT and total are calculated correctly;
- invalid customer, quantity, stock and coupon cases are rejected;
- a payment can succeed or fail;
- unpaid orders expire after 10 minutes;
- confirmation email processing is asynchronous;
- email failure does not affect payment success;
- a paid order can be fully refunded;
- order list and details are available and show order and payment statuses;
- the interface works on mobile and desktop;
- automated tests cover key scenarios;
- setup and architecture documentation are clear.
