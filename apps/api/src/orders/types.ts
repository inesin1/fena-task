import type { DeliveryCountry, OrderCurrency } from '@fena/shared'

export interface OrderItemInput {
  productId: string
  quantity: number
}

export interface CreateOrderInput {
  email: string
  items: OrderItemInput[]
  couponCode?: string
  deliveryCountry?: DeliveryCountry
  currency?: OrderCurrency
  idempotencyKey?: string
}

export interface CalculatedOrderTotals {
  subtotalMinor: number
  discountMinor: number
  netMinor: number
  vatMinor: number
  totalMinor: number
}

export type OrderCreationErrorCode =
  | 'UNKNOWN_CUSTOMER'
  | 'COUNTRY_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'EMPTY_ORDER'
  | 'INVALID_QUANTITY'
  | 'UNKNOWN_PRODUCT'
  | 'PRODUCT_PRICE_MISSING'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_COUPON'
  | 'ORDER_AMOUNT_TOO_LARGE'

export class OrderCreationError extends Error {
  constructor(
    public readonly code: OrderCreationErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'OrderCreationError'
  }
}
