import type { PrismaClient } from '../../generated/prisma/client.js'
import { claimNotification, MAX_ATTEMPTS } from './claim-notification.js'
import {
  EmailDeliveryError,
  type ConfirmationEmailProvider,
  type ConfirmationEmailSnapshot,
} from './confirmation-email.js'

const BATCH_SIZE = 100

export function getRetryDelay(attemptCount: number) {
  return Math.min(30 * 2 ** Math.max(0, attemptCount - 1), 900) * 1000
}

async function sendConfirmation(
  provider: ConfirmationEmailProvider,
  snapshot: ConfirmationEmailSnapshot,
  deliveryId: string,
) {
  try {
    await provider.send(snapshot, deliveryId)
    return null
  } catch (error) {
    return {
      temporary: error instanceof EmailDeliveryError && error.temporary,
      message: error instanceof Error ? error.message : 'Email delivery failed',
    }
  }
}

export async function processPendingNotifications(
  prisma: PrismaClient,
  provider: ConfirmationEmailProvider,
  clock = () => new Date(),
) {
  for (let count = 0; count < BATCH_SIZE; count++) {
    const notification = await claimNotification(prisma, clock())
    if (!notification) return
    if (notification === 'exhausted') continue

    const { id, attemptCount, order } = notification
    const failure = await sendConfirmation(
      provider,
      {
        orderId: order.id,
        customerEmail: order.customerEmail,
        currency: order.currency,
        subtotalMinor: order.subtotalMinor,
        discountMinor: order.discountMinor,
        vatMinor: order.vatMinor,
        totalMinor: order.totalMinor,
        items: order.items.map(
          ({ productName, quantity, unitPriceMinor, lineTotalMinor }) => ({
            productName,
            quantity,
            unitPriceMinor,
            lineTotalMinor,
          }),
        ),
      },
      id,
    )

    const now = clock()
    const retry = failure?.temporary && attemptCount < MAX_ATTEMPTS
    // Only the worker that owns this attempt can record its outcome.
    await prisma.notification.updateMany({
      where: { id, status: 'processing', attemptCount },
      data: {
        status: retry ? 'pending' : failure ? 'failed' : 'succeeded',
        ...(retry
          ? {
              availableAt: new Date(
                now.getTime() + getRetryDelay(attemptCount),
              ),
            }
          : {}),
        lastError: failure?.message ?? null,
        completedAt: retry ? null : now,
        updatedAt: now,
      },
    })
  }
}
