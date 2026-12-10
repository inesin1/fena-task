import type {
  CreateOrderRequest,
  Customer,
  Order,
  OrderDetails,
  OrderListResponse,
  OrderPreview,
  Payment,
  Product,
  Refund,
  ValidatedCoupon,
} from '@fena/shared'
import { request } from './client'

export { ApiRequestError, retryServerErrors } from './client'

export const api = {
  products: () => request<Product[]>('/products'),
  customer: (email: string) =>
    request<Customer>(`/customers?${new URLSearchParams({ email })}`),
  validateCoupon: (body: { email: string; code: string }) =>
    request<ValidatedCoupon>('/coupons/validate', body),
  previewOrder: (body: CreateOrderRequest) =>
    request<OrderPreview>('/orders/preview', body),
  createOrder: (body: CreateOrderRequest, idempotencyKey: string) =>
    request<Order>('/orders', body, idempotencyKey),
  orders: (params: { page: number; limit: number; customerEmail: string }) => {
    const query = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
      customerEmail: params.customerEmail,
    })
    return request<OrderListResponse>(`/orders?${query}`)
  },
  order: (id: string) =>
    request<OrderDetails>(`/orders/${encodeURIComponent(id)}`),
  pay: (
    id: string,
    simulatedResult: 'success' | 'failure',
    idempotencyKey: string,
  ) =>
    request<{ payment: Payment; order: Order }>(
      `/orders/${encodeURIComponent(id)}/payments`,
      { simulatedResult },
      idempotencyKey,
    ),
  refund: (id: string) =>
    request<{ refund: Refund; order: Order }>(
      `/orders/${encodeURIComponent(id)}/refunds`,
      {},
    ),
}
