export type DeliveryCountry = "GB" | "IE";
export type OrderCurrency = "GBP" | "EUR";
export type ProductCategory = "furniture" | "electronics" | null;

export type OrderStatus = "pending" | "paid" | "expired" | "refunded";
export type OrderPaymentStatus = "pending" | "succeeded" | "expired";
export type PaymentStatus = OrderPaymentStatus | "failed";
export type RefundStatus = "pending" | "succeeded";
export type NotificationStatus = "pending" | "processing" | "succeeded" | "failed";

export interface DiscountCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Exclude<ProductCategory, null> | null;
}

export type ValidatedCoupon = Omit<DiscountCoupon, "expired">;

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}

export interface HealthResponse {
  status: "ok";
  service: "api";
  timestamp: string;
}

export interface Product {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: ProductCategory;
  gbpMinor: number | null;
  eurMinor: number | null;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: DeliveryCountry;
  orderCurrency: OrderCurrency;
}

export interface CreateOrderRequest {
  email: string;
  items: Array<{ productId: string; quantity: number }>;
  couponCode?: string;
}

export interface OrderLine {
  productId: string;
  productName: string;
  category: ProductCategory;
  quantity: number;
  unitPriceMinor: number;
  lineSubtotalMinor: number;
  lineDiscountMinor: number;
  lineVatMinor: number;
  lineTotalMinor: number;
}

export interface OrderPreview {
  customerEmail: string;
  deliveryCountry: DeliveryCountry;
  currency: OrderCurrency;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  couponCode: string | null;
  couponPercentage: number | null;
  items: OrderLine[];
}

export interface Order extends OrderPreview {
  id: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  items: Array<OrderLine & { id: string }>;
}

export interface Payment {
  id: string;
  status: PaymentStatus;
  attemptNumber: number;
  simulatedResult: "success" | "failure" | null;
  completedAt: string | null;
  createdAt: string;
}

export interface Refund {
  id: string;
  status: RefundStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface OrderDetails extends Order {
  payments: Payment[];
  refunds: Refund[];
}

export interface OrderListResponse {
  items: Order[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}
