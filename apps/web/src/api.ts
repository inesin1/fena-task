import type {
  ApiError,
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

const baseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3001'

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

async function request<T>(
  path: string,
  body?: object,
  idempotencyKey?: string,
): Promise<T> {
  const headers = new Headers()
  if (body) headers.set('content-type', 'application/json')
  if (idempotencyKey) headers.set('idempotency-key', idempotencyKey)
  const response = await fetch(`${baseUrl}${path}`, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body && JSON.stringify(body),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const { error } = (payload ?? {}) as Partial<ApiError>
    throw new ApiRequestError(
      response.status,
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? `Request failed with HTTP ${response.status}`,
    )
  }
  return payload as T
}

export function retryServerErrors(failureCount: number, error: Error): boolean {
  const isClientError = error instanceof ApiRequestError && error.status < 500
  return !isClientError && failureCount < 2
}

export const api = {
  products: () => request<Product[]>('/products'),
  customer: (email: string) =>
    request<Customer>(`/customers?${new URLSearchParams({ email })}`),
  validateCoupon: (body: { email: string; code: string }) =>
    request<ValidatedCoupon>('/coupons/validate', body),
  previewOrder: (body: CreateOrderRequest) =>
    request<OrderPreview>('/orders/preview', body),
  createOrder: (body: CreateOrderRequest) => request<Order>('/orders', body),
  orders: (params: { page: number; limit: number; customerEmail?: string }) => {
    const query = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
    })
    if (params.customerEmail) query.set('customerEmail', params.customerEmail)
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
