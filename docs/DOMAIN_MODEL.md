# Orders Domain Model

This document defines the domain rules used as the starting point for the Orders module.

## Module boundaries

The module implements:

- order creation;
- order list and details;
- simulated payments;
- automatic expiration of unpaid orders;
- confirmation email processing;
- full refunds for paid orders.

Customer registration, authentication, customer management and product management are outside the assessment scope.

## Entities

### Customer

- `id: string`
- `name: string`
- `email: string`
- `deliveryCountry: "GB" | "IE"`
- `orderCurrency: "GBP" | "EUR"`
- `completedOrdersCount: number`
- `abandonedOrdersCount: number`
- `discountCoupons: DiscountCoupon[]`

A customer is found by email. Unknown email addresses cannot create an order.

### DiscountCoupon

- `code: string`
- `expired: boolean`
- `discountPercentage: number`
- `category: "furniture" | "electronics" | null`

A coupon is eligible when:

- it is not expired;
- it belongs to the customer placing the order;
- its category is null or matches the product category;
- the product has a price in the order currency.

The discount percentage must be between 1 and 100.

### Product

- `id: string`
- `name: string`
- `shortDescription: string`
- `inStock: number`
- `allowSellingWhenOutOfStock: boolean`
- `category: "furniture" | "electronics" | null`
- `priceList: PriceList`

The price list uses integer minor units:

- `gbpMinor: number | null`
- `eurMinor: number | null`

The order item stores the product name, category and unit price at creation time.

### Order

The order stores:

- customer and email information;
- delivery country and currency;
- order and payment statuses;
- subtotal, discount, VAT and total;
- coupon snapshot;
- expiration timestamp;
- paid and refunded timestamps;
- creation and update timestamps;
- immutable order items.

### OrderItem

- product identifier;
- product name snapshot;
- product category snapshot;
- quantity;
- unit price snapshot;
- line subtotal;
- line discount;
- line VAT;
- line total.

### Payment

- order identifier;
- status;
- attempt number;
- simulated result;
- creation and completion timestamps.

### Refund

- order identifier;
- status;
- creation and completion timestamps.

Partial refunds are outside the domain scope.

## Monetary calculations

All monetary values use minor units:

- GBP: pence;
- EUR: cents.

No `float` values are used for calculations:

```text
subtotalMinor = sum(unitPriceMinor * quantity)
discountMinor = round(subtotalMinor * couponPercentage / 100)
netMinor = subtotalMinor - discountMinor
vatMinor = round(netMinor * vatRateBasisPoints / 10000)
totalMinor = netMinor + vatMinor
```

VAT basis points:

- GB: 2000 basis points, or 20%;
- IE: 2300 basis points, or 23%.

The implementation must define and consistently apply rounding for intermediate percentages.

## Order statuses

- `pending`: created and awaiting payment;
- `paid`: payment succeeded;
- `expired`: payment period elapsed;
- `refunded`: paid order was fully refunded.

Allowed transitions:

```text
pending -> paid
pending -> expired
paid -> refunded
```

Other transitions are prohibited.

## Payment statuses

- `pending`
- `succeeded`
- `failed`
- `expired`

Allowed transitions:

```text
pending -> succeeded
pending -> failed
pending -> expired
```

Successful payment and order status updates must be atomic.

## Refund statuses

- `pending`
- `succeeded`

Allowed transition:

```text
pending -> succeeded
```

Refund is available only for a paid order.

## Inventory rules

- Normal products cannot be ordered above `inStock`.
- Products with `allowSellingWhenOutOfStock: true` may be sold when stock is exhausted.
- Stock is updated atomically with order creation.
- Failed or expired payments do not restore stock in the simplified local implementation.
- Stock restoration behavior must be documented before adding it to a production implementation.

## Payment expiration

`expiresAt` is set to `createdAt + 10 minutes`.

An expiration worker expires an order only if:

- order status is `pending`;
- payment status is `pending`;
- current time is at or beyond `expiresAt`.

Expiration must not depend on browser activity.

## Confirmation email

After successful payment:

1. Create a durable notification event or queue task.
2. Return payment completion without waiting for email delivery.
3. Leave payment and order status unchanged if delivery fails.
4. Retry temporary failures with backoff.
5. Record permanent failures for operational inspection.

## Assumptions

1. GB VAT is 20%.
2. IE VAT is 23%.
3. Supported delivery countries are GB and IE.
4. GB orders use GBP and IE orders use EUR.
5. Coupons apply only to their assigned customer.
6. Partial refunds are unsupported.
7. The source PDF does not provide concrete seed customers or products.
8. Product and stock changes do not modify existing order snapshots.
9. Authentication is outside the assessment scope.
10. Real payment and email integrations are simulated.

## Known limitations

- Email delivery is simulated.
- Payment processing is simulated.
- Customer authentication is absent.
- Stock is not restored after failed or expired payments in the local model.
- No delivery charge is calculated.
- No payment ledger or accounting settlement is modeled.
- No partial refund or exchange flow exists.
- No external tax provider is integrated.
