import type { Customer, OrderDetails, Product } from '@fena/shared'

export const customer: Customer = {
  id: 'customer-gb-1',
  name: 'Alice Morgan',
  email: 'alice@example.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
}

export function buildProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'product-chair',
    name: 'Oak Dining Chair',
    shortDescription: 'Solid oak dining chair',
    inStock: 12,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    gbpMinor: 12999,
    eurMinor: 14999,
    ...overrides,
  }
}

export function buildOrder(
  overrides: Partial<OrderDetails> = {},
): OrderDetails {
  return {
    id: 'order-1',
    customerEmail: customer.email,
    deliveryCountry: 'GB',
    currency: 'GBP',
    status: 'pending',
    paymentStatus: 'pending',
    subtotalMinor: 25998,
    discountMinor: 2600,
    vatMinor: 4680,
    vatRateBasisPoints: 2000,
    totalMinor: 28078,
    couponCode: 'FURNITURE10',
    couponPercentage: 10,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    paidAt: null,
    refundedAt: null,
    createdAt: new Date().toISOString(),
    items: [
      {
        id: 'item-1',
        productId: 'product-chair',
        productName: 'Oak Dining Chair',
        category: 'furniture',
        quantity: 2,
        unitPriceMinor: 12999,
        lineSubtotalMinor: 25998,
        lineDiscountMinor: 2600,
        lineVatMinor: 4680,
        lineTotalMinor: 28078,
      },
    ],
    payments: [],
    refunds: [],
    ...overrides,
  }
}

export const emptyOrderList = {
  items: [],
  total: 0,
  page: 1,
  limit: 10,
  pages: 0,
}
