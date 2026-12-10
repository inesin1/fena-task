import type { PrismaClient } from '../generated/prisma/client.js'
import { SimulatedEmailProvider } from './notifications/confirmation-email.js'
import { processPendingNotifications } from './notifications/deliver-notifications.js'
import { expireOverdueOrders } from './orders/index.js'

export function readPollingInterval(name: string) {
  const intervalMs = Number(process.env[name] ?? 5_000)
  if (
    !Number.isInteger(intervalMs) ||
    intervalMs < 1 ||
    intervalMs > 2_147_483_647
  ) {
    throw new Error(`${name} must be an integer between 1 and 2147483647`)
  }
  return intervalMs
}

export function startPollingWorker(
  name: string,
  intervalMs: number,
  run: () => Promise<unknown>,
) {
  let stopping = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: Promise<unknown>

  function poll() {
    active = Promise.resolve()
      .then(run)
      .catch((error) => console.error(`${name} worker failed`, error))
      .finally(() => {
        if (stopping) return
        timer = setTimeout(poll, intervalMs)
        timer.unref()
      })
  }

  poll()
  return async () => {
    stopping = true
    clearTimeout(timer)
    await active
  }
}

export function startWorkers(prisma: PrismaClient) {
  const emailProvider = new SimulatedEmailProvider()
  const stops = [
    startPollingWorker(
      'Expiration',
      readPollingInterval('EXPIRATION_INTERVAL_MS'),
      () => expireOverdueOrders(prisma),
    ),
    startPollingWorker(
      'Notification',
      readPollingInterval('NOTIFICATION_INTERVAL_MS'),
      () => processPendingNotifications(prisma, emailProvider),
    ),
  ]
  return () => Promise.all(stops.map((stop) => stop()))
}
