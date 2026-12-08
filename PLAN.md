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

## Repository language policy

All public documentation and code comments must be written in English.

This includes:

- README and all Markdown files;
- architecture and domain documentation;
- code comments and TODOs;
- API-facing descriptions;
- setup instructions;
- test descriptions;
- commit-level documentation where applicable.

Business-facing identifiers and enum values may remain in English API terms such as `pending`, `paid`, `expired`, `refunded`, `GB`, `IE`, `GBP` and `EUR`.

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

See [Domain Model](docs/DOMAIN_MODEL.md).

### Accepted assumptions

- GB VAT is 20%.
- IE VAT is 23%.
- Delivery is supported only for GB and IE.
- A customer order uses the customer's configured currency.
- GB customers use GBP and IE customers use EUR.
- A coupon must belong to the customer and must not be expired.
- A coupon without a category applies to all supported product categories.
- A coupon with a category applies only to matching products.
- Prices are stored and calculated in integer minor units.
- VAT and discount snapshots are fixed when an order is created.
- Partial refunds are out of scope.
- Refund is available only for a paid order.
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

**Status:** Completed. The database model is implemented in [schema.prisma](apps/api/prisma/schema.prisma).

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

Payment:
pending -> succeeded
pending -> failed
pending -> expired

Refund:
pending -> succeeded
```

Duplicate transitions must be rejected or made idempotent.

## Phase 4: Order calculation and creation

**Status:** Completed. Calculation and creation logic are implemented in [src/orders/](apps/api/src/orders/).

### Calculation rules

```text
subtotalMinor = sum(unitPriceMinor * quantity)
discountMinor = round(subtotalMinor * couponPercentage / 100)
netMinor = subtotalMinor - discountMinor
vatMinor = round(netMinor * vatRateBasisPoints / 10000)
totalMinor = netMinor + vatMinor
```

All calculations must use integer minor units and not floating-point money values.

### Creation transaction

1. Find the customer by email.
2. Validate country and currency.
3. Validate products and quantities.
4. Validate stock.
5. Validate the coupon.
6. Calculate and freeze order amounts.
7. Create the order and order items.
8. Update stock atomically.
9. Set `expiresAt` to 10 minutes after creation.

Every operation must roll back on validation or persistence failure.

## Phase 5: Backend API

Minimum endpoints:

- `GET /health`
- `GET /products`
- `GET /customers?email=...`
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
- idempotent payment and refund operations;
- pagination for order lists.

## Phase 6: Payment and expiration

### Payment

- A pending order may receive a simulated successful or failed payment attempt.
- Successful payment changes payment to `succeeded` and order to `paid` atomically.
- Failed payment changes payment to `failed` and leaves the order pending.
- A retry may be allowed until the order expires.

### Expiration

The expiration worker must update an order only when:

```text
order.status == pending
payment.status == pending
currentTime >= expiresAt
```

Expiration must not depend on browser activity or an open frontend session.

The local implementation may use Redis/BullMQ or a simulated in-process scheduler.

## Phase 7: Asynchronous confirmation email

- Successful payment creates a durable notification task or outbox event.
- The payment endpoint must not wait for email delivery.
- Email delivery failure must not change payment or order status.
- Temporary failures must support retry with backoff.
- Permanent failures must be recorded as failed notifications.
- The email message should use the immutable order snapshot.

## Phase 8: Refund

- Full refund is available only for paid orders.
- Processing is simulated locally.
- Refund and order status updates must be atomic.
- A second refund must be rejected or remain idempotent.
- Partial refunds are not implemented.

## Phase 9: Frontend

Implement a responsive single-page experience containing:

- product catalog;
- email and coupon inputs;
- quantity selection;
- order preview with subtotal, discount, VAT and total;
- payment success/failure simulation;
- order list;
- order details;
- available payment and refund actions;
- loading and error states.

## Phase 10: Automated tests

### Backend unit tests

- unknown customer email;
- insufficient stock;
- invalid quantity;
- GB VAT;
- IE VAT;
- expired coupon;
- category-specific coupon;
- discount calculation;
- VAT calculation;
- duplicate payment;
- invalid refund state;
- duplicate refund.

### Integration tests

- transaction rollback on order creation failure;
- atomic payment state transition;
- payment failure leaves order pending;
- expiration after 10 minutes;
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

The final README must contain:

- setup instructions;
- environment variables;
- database commands;
- test commands;
- assumptions;
- limitations;
- implemented local components;
- simulated components;
- production-only components;
- Mermaid architecture diagram;
- AI-assisted development summary.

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
- order list and details are available;
- the interface works on mobile and desktop;
- automated tests cover key scenarios;
- setup and architecture documentation are clear;
- all public documentation and comments are in English.
