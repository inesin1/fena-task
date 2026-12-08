import type {
  Customer,
  DiscountCoupon,
  Product,
  Order,
  DeliveryCountry,
  OrderCurrency,
  ProductCategory,
} from "../../generated/prisma/client.js";

export type {
  Customer,
  DiscountCoupon,
  Product,
  Order,
  DeliveryCountry,
  OrderCurrency,
  ProductCategory,
};

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface CreateOrderInput {
  email: string;
  items: OrderItemInput[];
  couponCode?: string;
  deliveryCountry?: DeliveryCountry;
  currency?: OrderCurrency;
}

export interface CalculatedOrderTotals {
  subtotalMinor: number;
  discountMinor: number;
  netMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export type OrderCreationErrorCode =
  | "UNKNOWN_CUSTOMER"
  | "COUNTRY_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "INVALID_QUANTITY"
  | "UNKNOWN_PRODUCT"
  | "PRODUCT_PRICE_MISSING"
  | "INSUFFICIENT_STOCK"
  | "INVALID_COUPON";

export class OrderCreationError extends Error {
  constructor(
    public readonly code: OrderCreationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OrderCreationError";
  }
}
