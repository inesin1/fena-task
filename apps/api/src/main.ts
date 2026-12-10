import './environment.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.js'
import { createApp } from './http/app.js'
import { SimulatedEmailProvider } from './notifications/confirmation-email.js'
import { processPendingNotifications } from './notifications/deliver-notifications.js'
import { expireOverdueOrders } from './orders/index.js'
import { readPollingInterval, startPollingWorker } from './polling-worker.js'

const port = Number(process.env.API_PORT ?? 3001)
const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL is required')
const expirationInterval = readPollingInterval('EXPIRATION_INTERVAL_MS')
const notificationInterval = readPollingInterval('NOTIFICATION_INTERVAL_MS')
const emailProvider = new SimulatedEmailProvider()

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
})
const app = createApp(prisma)
const stopExpirationWorker = startPollingWorker(
  'Expiration',
  expirationInterval,
  () => expireOverdueOrders(prisma),
)
const stopNotificationWorker = startPollingWorker(
  'Notification',
  notificationInterval,
  () => processPendingNotifications(prisma, emailProvider),
)

const server = app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`)
})

let shuttingDown = false

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return
    shuttingDown = true

    const serverClosed = new Promise<void>((resolve) =>
      server.close(() => resolve()),
    )
    void Promise.all([
      serverClosed,
      stopExpirationWorker(),
      stopNotificationWorker(),
    ])
      .then(() => prisma.$disconnect())
      .catch((error) => {
        console.error('API shutdown failed', error)
        process.exitCode = 1
      })
  })
}
