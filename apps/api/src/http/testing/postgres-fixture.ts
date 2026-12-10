import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, beforeAll, describe } from 'vitest'
import { PrismaClient, type Prisma } from '../../../generated/prisma/client.js'
import { createApp } from '../app.js'

const databaseUrl = process.env.FENA_TEST_DATABASE_URL

export function postgresFixture(
  name: string,
  run: (context: {
    getPrisma: () => PrismaClient
    get: (path: string) => Promise<Response>
    post: (path: string, body?: object, key?: string) => Promise<Response>
    createOrder: () => Promise<string>
    createProduct: (data: Partial<Prisma.ProductCreateInput>) => Promise<string>
    getCustomerCounts: () => Promise<{
      completedOrdersCount: number
      abandonedOrdersCount: number
    }>
    customerEmail: string
    productId: string
  }) => void,
) {
  describe.skipIf(!databaseUrl)(name, () => {
    const customerId = randomUUID()
    const productId = randomUUID()
    const customerEmail = `${customerId}@example.test`
    const productIds = [productId]
    let prisma: PrismaClient
    let server: Server | undefined
    let baseUrl: string

    beforeAll(async () => {
      prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: databaseUrl }),
      })
      await prisma.customer.create({
        data: {
          id: customerId,
          name: 'Test customer',
          email: customerEmail,
          deliveryCountry: 'GB',
          orderCurrency: 'GBP',
        },
      })
      await prisma.product.create({
        data: {
          id: productId,
          name: 'Test product',
          shortDescription: 'Test item',
          inStock: 10,
          gbpMinor: 500,
        },
      })
      server = createApp(prisma).listen(0, '127.0.0.1')
      await once(server, 'listening')
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    afterAll(async () => {
      if (server)
        await new Promise<void>((resolve) => server!.close(() => resolve()))
      if (!prisma) return
      try {
        await prisma.$transaction([
          prisma.refund.deleteMany({ where: { order: { customerId } } }),
          prisma.order.deleteMany({ where: { customerId } }),
          prisma.customer.deleteMany({ where: { id: customerId } }),
          prisma.product.deleteMany({ where: { id: { in: productIds } } }),
        ])
      } finally {
        await prisma.$disconnect()
      }
    })

    const post = (path: string, body?: object, key?: string) => {
      const headers = new Headers({ 'content-type': 'application/json' })
      if (key) headers.set('idempotency-key', key)
      return fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })
    }

    const createOrder = async () => {
      const response = await post('/orders', {
        email: customerEmail,
        items: [{ productId, quantity: 1 }],
      })
      if (response.status !== 201)
        throw new Error(`Order creation failed with HTTP ${response.status}`)
      return ((await response.json()) as { id: string }).id
    }

    const createProduct = async (data: Partial<Prisma.ProductCreateInput>) => {
      const id = randomUUID()
      productIds.push(id)
      await prisma.product.create({
        data: {
          id,
          name: 'Extra product',
          shortDescription: 'Test item',
          inStock: 10,
          gbpMinor: 500,
          ...data,
        },
      })
      return id
    }

    run({
      getPrisma: () => prisma,
      get: (path) => fetch(`${baseUrl}${path}`),
      post,
      createOrder,
      createProduct,
      getCustomerCounts: () =>
        prisma.customer.findUniqueOrThrow({
          where: { id: customerId },
          select: { completedOrdersCount: true, abandonedOrdersCount: true },
        }),
      customerEmail,
      productId,
    })
  })
}
