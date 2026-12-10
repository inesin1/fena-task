import type { PrismaClient } from '../../generated/prisma/client.js'
import {
  idempotencyKeyOmit,
  lockOrder,
  OrderActionError,
} from './order-state.js'

export async function refundOrder(prisma: PrismaClient, id: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id)
    const existing = await tx.refund.findUnique({ where: { orderId: id } })
    if (existing) return { refund: existing, order, idempotent: true }
    if (order.status !== 'paid' || order.paymentStatus !== 'succeeded') {
      throw new OrderActionError(
        'REFUND_NOT_AVAILABLE',
        'Only paid orders can be refunded',
      )
    }

    const now = new Date()
    const refundedOrder = await tx.order.update({
      where: { id, status: 'paid', paymentStatus: 'succeeded' },
      data: { status: 'refunded', refundedAt: now },
      include: { items: true },
      omit: idempotencyKeyOmit,
    })
    // A refunded order no longer counts as a completed purchase.
    await tx.customer.update({
      where: { id: order.customerId },
      data: { completedOrdersCount: { decrement: 1 } },
    })
    const refund = await tx.refund.create({
      data: { orderId: id, status: 'succeeded', completedAt: now },
    })
    return { refund, order: refundedOrder, idempotent: false }
  })
}
