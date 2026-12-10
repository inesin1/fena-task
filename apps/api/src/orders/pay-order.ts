import type {
  PaymentSimulation,
  PrismaClient,
} from '../../generated/prisma/client.js'
import { expirePendingOrders } from './expire-orders.js'
import { lockOrder, OrderActionError } from './order-state.js'

const paymentOmit = { idempotencyKey: true } as const

export async function payOrder(
  prisma: PrismaClient,
  id: string,
  simulatedResult: PaymentSimulation,
  idempotencyKey?: string,
) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id)

    if (idempotencyKey !== undefined) {
      const payment = await tx.payment.findUnique({
        where: { orderId_idempotencyKey: { orderId: id, idempotencyKey } },
        omit: paymentOmit,
      })
      if (payment) {
        if (payment.simulatedResult !== simulatedResult) {
          throw new OrderActionError(
            'IDEMPOTENCY_KEY_CONFLICT',
            'Payment key was already used with a different result',
          )
        }
        return { payment, order, idempotent: true }
      }
    }

    if (order.status === 'refunded')
      throw new OrderActionError('ORDER_NOT_PENDING', 'Order is not pending')
    if (order.paymentStatus === 'succeeded') {
      const payment = await tx.payment.findFirstOrThrow({
        where: { orderId: id, status: 'succeeded' },
        omit: paymentOmit,
      })
      return { payment, order, idempotent: true }
    }
    if (order.status === 'expired') return null
    if (order.status !== 'pending' || order.paymentStatus !== 'pending') {
      throw new OrderActionError('ORDER_NOT_PENDING', 'Order is not pending')
    }

    const now = new Date()
    if (order.expiresAt <= now) {
      await expirePendingOrders(tx, [id], now)
      return null
    }

    const previous = await tx.payment.findFirst({
      where: { orderId: id },
      orderBy: { attemptNumber: 'desc' },
      select: { id: true, status: true, attemptNumber: true },
    })
    const status = simulatedResult === 'success' ? 'succeeded' : 'failed'
    const data = {
      status,
      simulatedResult,
      completedAt: now,
      idempotencyKey,
    } as const
    const payment =
      previous?.status === 'pending'
        ? await tx.payment.update({
            where: { id: previous.id },
            data,
            omit: paymentOmit,
          })
        : await tx.payment.create({
            data: {
              ...data,
              orderId: id,
              attemptNumber: (previous?.attemptNumber ?? 0) + 1,
            },
            omit: paymentOmit,
          })
    if (status === 'failed') return { payment, order, idempotent: false }

    const paidOrder = await tx.order.update({
      where: {
        id,
        status: 'pending',
        paymentStatus: 'pending',
        expiresAt: { gt: now },
      },
      data: { status: 'paid', paymentStatus: 'succeeded', paidAt: now },
      include: { items: true },
    })
    await tx.customer.update({
      where: { id: order.customerId },
      data: { completedOrdersCount: { increment: 1 } },
    })
    await tx.notification.create({ data: { orderId: id } })
    return { payment, order: paidOrder, idempotent: false }
  })

  // Report expiration after committing the state change.
  if (!result) throw new OrderActionError('ORDER_EXPIRED', 'Order has expired')
  return result
}
