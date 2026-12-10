import type { ApiError } from '@fena/shared'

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

export async function request<T>(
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
