export type DeliveryCountry = "GB" | "IE";
export type OrderCurrency = "GBP" | "EUR";
export type ProductCategory = "furniture" | "electronics" | null;

export type OrderStatus = "pending" | "paid" | "expired" | "refunded";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "expired";
export type RefundStatus = "pending" | "succeeded";
export type NotificationStatus = "pending" | "processing" | "succeeded" | "failed";

export interface DiscountCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Exclude<ProductCategory, null> | null;
}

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
