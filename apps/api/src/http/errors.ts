import type { ApiError } from '@fena/shared'
import type { NextFunction, Request, Response } from 'express'
import type { z } from 'zod'
import {
  OrderActionError,
  OrderCreationError,
  type OrderActionErrorCode,
  type OrderCreationErrorCode,
} from '../orders/index.js'

export class ApiHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiHttpError'
  }
}

const creationStatus = {
  UNKNOWN_CUSTOMER: 404,
  UNKNOWN_PRODUCT: 404,
  COUNTRY_MISMATCH: 409,
  CURRENCY_MISMATCH: 409,
  INSUFFICIENT_STOCK: 409,
  INVALID_COUPON: 409,
  EMPTY_ORDER: 422,
  INVALID_QUANTITY: 422,
  PRODUCT_PRICE_MISSING: 422,
  ORDER_AMOUNT_TOO_LARGE: 422,
} satisfies Record<OrderCreationErrorCode, number>

const actionStatus = {
  ORDER_NOT_FOUND: 404,
  ORDER_NOT_PENDING: 409,
  ORDER_EXPIRED: 409,
  REFUND_NOT_AVAILABLE: 409,
  IDEMPOTENCY_KEY_CONFLICT: 409,
} satisfies Record<OrderActionErrorCode, number>

export function parseRequest<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const message = parsed.error.issues
      .map(({ path, message }) =>
        path.length ? `${path.join('.')}: ${message}` : message,
      )
      .join(', ')
    throw new ApiHttpError(400, 'INVALID_REQUEST', message)
  }
  return parsed.data
}

function toHttpError(error: unknown): ApiHttpError {
  if (error instanceof ApiHttpError) return error
  if (error instanceof OrderCreationError) {
    return new ApiHttpError(
      creationStatus[error.code],
      error.code,
      error.message,
    )
  }
  if (error instanceof OrderActionError) {
    return new ApiHttpError(actionStatus[error.code], error.code, error.message)
  }
  if (error instanceof Error && 'type' in error) {
    switch (error.type) {
      case 'entity.parse.failed':
        return new ApiHttpError(400, 'INVALID_REQUEST', 'Invalid JSON body')
      case 'entity.too.large':
        return new ApiHttpError(
          413,
          'BODY_TOO_LARGE',
          'Request body is too large',
        )
      case 'charset.unsupported':
      case 'encoding.unsupported':
        return new ApiHttpError(
          415,
          'UNSUPPORTED_BODY',
          'Unsupported request body encoding',
        )
    }
  }
  return new ApiHttpError(500, 'INTERNAL_ERROR', 'Unexpected error')
}

export function handleError(
  error: unknown,
  _request: Request,
  response: Response,
  next: NextFunction,
) {
  if (response.headersSent) {
    next(error)
    return
  }
  const { status, code, message } = toHttpError(error)
  const body: ApiError = { error: { code, message } }
  response.status(status).json(body)
}
