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

The Orders module maintains the order counters in the same transaction as the order transition:

- a successful payment increments `completedOrdersCount`;
- expiration increments `abandonedOrdersCount`;
- a refund decrements `completedOrdersCount`, because a refunded order is no longer a completed purchase. Otherwise a pay-and-refund cycle could inflate the counter.

Seeded values represent order history before the Orders module.

### DiscountCoupon

- `code: string`
- `expired: boolean`
- `discountPercentage: number`
- `category: "furniture" | "electronics" | null`

A coupon must belong to the customer and be unexpired. A coupon with no category applies to all items. A category coupon discounts only matching items in a mixed order and is rejected if no item matches. Each item must have a price in the order currency. The discount percentage must be between 1 and 100.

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
- order status and aggregate payment status;
- subtotal, discount, VAT and total;
- VAT rate in basis points;
- coupon snapshot;
- optional client idempotency key, unique per customer;
- expiration timestamp;
- paid and refunded timestamps;
- creation and update timestamps;
- immutable order items.

### OrderItem

- product identifier;
- product name snapshot;
- product category snapshot;
- quantity;
- reserved quantity taken from stock;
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
eligibleSubtotalMinor = sum(unitPriceMinor * quantity for coupon-eligible items)
discountMinor = round(eligibleSubtotalMinor * couponPercentage / 100)
netMinor = subtotalMinor - discountMinor
vatMinor = round(netMinor * vatRateBasisPoints / 10000)
totalMinor = netMinor + vatMinor
```

VAT basis points:

- GB: 2000 basis points, or 20%;
- IE: 2300 basis points, or 23%.

Percentages round half up. Allocate the discount across eligible lines in proportion to their subtotals and VAT across lines in proportion to their net amounts. Distribute remaining minor units to the largest fractional remainders, using cart order to break ties. Lines with zero weight receive zero.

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

## Order payment status

An order has aggregate payment status `pending`, `succeeded` or `expired`. A failed attempt leaves it pending. A refund leaves the successful payment on record.

## Payment attempt statuses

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

An order can have at most one successful payment attempt. On success, update the attempt and both order statuses atomically.

## Refund statuses

- `pending`
- `succeeded`

Allowed transition:

```text
pending -> succeeded
```

The simulated refund completes immediately, so local refunds are stored as `succeeded`. `pending` is kept for a real provider that confirms refunds asynchronously.

Refund is available only for a paid order.

## Inventory rules

- Normal products cannot be ordered above `inStock`.
- Products with `allowSellingWhenOutOfStock: true` consume available stock and may be sold beyond it. Stock stays at zero for the unfulfilled quantity.
- Stock is updated atomically with order creation. Transactions lock and update products in product ID order.
- Each order item records `reservedQuantity`, the units actually taken from stock. For a backorder this is the stock available at creation, not the full quantity.
- Expiration returns each item's `reservedQuantity` to stock in the same transaction. A failed payment does not release stock, because the order can still be paid until it expires.
- A refund does not restore stock. A refund returns money, not goods: without a fulfilment and returns flow, the system cannot know whether items were shipped or came back in sellable condition. Restocking belongs to a future returns flow.

## Payment expiration

`expiresAt` is set to `createdAt + 10 minutes`.

An expiration worker expires an order only if:

- order status is `pending`;
- the order's aggregate payment status is `pending`;
- current time is at or beyond `expiresAt`.

Expire the order and its aggregate payment status atomically, along with any pending payment attempt. A failed attempt stays failed in the payment history and does not prevent expiration. Payment and expiration must condition their writes on the current order status and the same deadline. The worker runs independently of browser activity.

## Confirmation email

After successful payment:

1. Create one durable confirmation notification per order in the payment transaction.
2. Return payment completion without waiting for email delivery.
3. Leave payment and order status unchanged if delivery fails.
4. Retry temporary failures with backoff.
5. Record permanent failures for operational inspection.

The email is rendered from the order snapshot: order lines, subtotal, coupon discount, VAT with its rate, and total.

## Assumptions

1. GB VAT is 20%.
2. IE VAT is 23%.
3. Supported delivery countries are GB and IE.
4. GB orders use GBP and IE orders use EUR.
5. Coupons apply only to their assigned customer and can be reused until they are marked expired.
6. Partial refunds are unsupported. A full refund does not restore stock.
7. The source PDF does not provide concrete seed customers or products.
8. Product and stock changes do not modify existing order snapshots.
9. Authentication is outside the assessment scope.
10. Real payment and email integrations are simulated.

## Known limitations

- Email delivery is simulated.
- Payment processing is simulated.
- Customer authentication is absent.
- Stock is not restored after refunds.
- No delivery charge is calculated.
- No payment ledger or accounting settlement is modeled.
- No partial refund or exchange flow exists.
- No external tax provider is integrated.
