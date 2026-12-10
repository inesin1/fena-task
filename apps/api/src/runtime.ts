import './environment.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.js'

export function createPrisma() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
}

export function onShutdown(name: string, shutdown: () => Promise<unknown>) {
  let shuttingDown = false
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      if (shuttingDown) return
      shuttingDown = true
      shutdown().catch((error) => {
        console.error(`${name} shutdown failed`, error)
        process.exitCode = 1
      })
    })
  }
}
