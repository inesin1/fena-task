import type { Prisma } from '../../generated/prisma/client.js'

export type OrderActionErrorCode =
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_PENDING'
  | 'ORDER_EXPIRED'
  | 'REFUND_NOT_AVAILABLE'
  | 'IDEMPOTENCY_KEY_CONFLICT'

// Idempotency keys are internal and never returned to clients.
export const idempotencyKeyOmit = { idempotencyKey: true } as const

export class OrderActionError extends Error {
  constructor(
    public readonly code: OrderActionErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'OrderActionError'
  }
}

export async function lockOrder(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE
  `
  if (rows.length === 0) {
    throw new OrderActionError('ORDER_NOT_FOUND', 'Order not found')
  }
  return tx.order.findUniqueOrThrow({
    where: { id },
    include: { items: true },
    omit: idempotencyKeyOmit,
  })
}
