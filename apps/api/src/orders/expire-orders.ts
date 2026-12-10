import type { Prisma, PrismaClient } from '../../generated/prisma/client.js'

const BATCH_SIZE = 100

export async function expirePendingOrders(
  tx: Prisma.TransactionClient,
  ids: string[],
  now: Date,
) {
  if (ids.length === 0) return 0

  const expired = await tx.order.updateManyAndReturn({
    where: {
      id: { in: ids },
      status: 'pending',
      paymentStatus: 'pending',
      expiresAt: { lte: now },
    },
    data: { status: 'expired', paymentStatus: 'expired', updatedAt: now },
    select: { id: true, customerId: true },
  })
  if (expired.length === 0) return 0
  const expiredIds = expired.map(({ id }) => id)

  await tx.payment.updateMany({
    where: { orderId: { in: expiredIds }, status: 'pending' },
    data: { status: 'expired', completedAt: now, updatedAt: now },
  })

  // Return reserved stock, locking products in the same order as order creation.
  const released = await tx.orderItem.groupBy({
    by: ['productId'],
    where: { orderId: { in: expiredIds }, reservedQuantity: { gt: 0 } },
    _sum: { reservedQuantity: true },
    orderBy: { productId: 'asc' },
  })
  for (const { productId, _sum } of released) {
    await tx.product.update({
      where: { id: productId },
      data: { inStock: { increment: _sum.reservedQuantity ?? 0 } },
    })
  }

  const abandoned = new Map<string, number>()
  for (const { customerId } of expired) {
    abandoned.set(customerId, (abandoned.get(customerId) ?? 0) + 1)
  }
  // Lock customers in the same order across concurrent sweeps.
  const byCustomerId = [...abandoned].sort(([left], [right]) =>
    left < right ? -1 : 1,
  )
  for (const [customerId, count] of byCustomerId) {
    await tx.customer.update({
      where: { id: customerId },
      data: { abandonedOrdersCount: { increment: count } },
    })
  }
  return expired.length
}

function expireBatch(prisma: PrismaClient, now: Date) {
  return prisma.$transaction(async (tx) => {
    // Leave rows locked by payment or another worker for the next sweep.
    const orders = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "Order"
      WHERE "status" = 'pending' AND "paymentStatus" = 'pending' AND "expiresAt" <= ${now}
      ORDER BY "expiresAt", "id"
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    `
    const expiredCount = await expirePendingOrders(
      tx,
      orders.map(({ id }) => id),
      now,
    )
    return { scanned: orders.length, expiredCount }
  })
}

// Short transactions per batch; keep going until the backlog is drained.
export async function expireOverdueOrders(
  prisma: PrismaClient,
  now = new Date(),
) {
  let expiredCount = 0
  for (;;) {
    const batch = await expireBatch(prisma, now)
    expiredCount += batch.expiredCount
    if (batch.scanned < BATCH_SIZE) return { expiredCount }
  }
}
