import type { PrismaClient } from '../../generated/prisma/client.js'

export const MAX_ATTEMPTS = 5
const LEASE_MS = 60_000

export async function claimNotification(prisma: PrismaClient, now: Date) {
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string; attemptCount: number }[]>`
      SELECT "id", "attemptCount"
      FROM "Notification"
      WHERE "status" IN ('pending', 'processing') AND "availableAt" <= ${now}
      ORDER BY "availableAt", "id"
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `
    if (!row) return null

    if (row.attemptCount >= MAX_ATTEMPTS) {
      await tx.notification.update({
        where: { id: row.id },
        data: {
          status: 'failed',
          lastError: 'Final delivery lease expired',
          completedAt: now,
          updatedAt: now,
        },
      })
      return 'exhausted' as const
    }

    return tx.notification.update({
      where: { id: row.id },
      data: {
        status: 'processing',
        attemptCount: { increment: 1 },
        availableAt: new Date(now.getTime() + LEASE_MS),
        updatedAt: now,
      },
      include: { order: { include: { items: true } } },
    })
  })
}
