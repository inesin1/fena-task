import { expect, it } from 'vitest'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'order creation with PostgreSQL',
  ({ getPrisma, get, post, createProduct, customerEmail }) => {
    const order = (productId: string, quantity = 1) =>
      post('/orders', {
        email: customerEmail,
        items: [{ productId, quantity }],
      })

    async function waitForBlockedStockUpdate() {
      const prisma = getPrisma()
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
        SELECT count(*)::integer AS "blocked"
        FROM pg_stat_activity
        WHERE "wait_event_type" = 'Lock' AND "query" LIKE '%UPDATE "Product"%'
      `
        if (blocked) return
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      throw new Error('Stock update did not wait for the product lock')
    }

    it('should consume available stock for backorders without making it negative', async () => {
      const prisma = getPrisma()
      const productId = await createProduct({
        inStock: 2,
        allowSellingWhenOutOfStock: true,
      })

      const first = await order(productId, 5)
      const second = await order(productId, 1)

      expect([first.status, second.status]).toEqual([201, 201])
      await expect(
        prisma.product.findUniqueOrThrow({ where: { id: productId } }),
      ).resolves.toMatchObject({
        inStock: 0,
      })
    })

    it('should not oversell a regular item under concurrent orders', async () => {
      const prisma = getPrisma()
      const productId = await createProduct({ inStock: 3 })

      const responses = await Promise.all(
        Array.from({ length: 6 }, () => order(productId)),
      )

      expect(responses.map(({ status }) => status).sort()).toEqual([
        201, 201, 201, 409, 409, 409,
      ])
      await expect(
        prisma.product.findUniqueOrThrow({ where: { id: productId } }),
      ).resolves.toMatchObject({
        inStock: 0,
      })
      await expect(
        prisma.orderItem.count({ where: { productId } }),
      ).resolves.toBe(3)
      await expect(
        prisma.payment.count({
          where: { order: { items: { some: { productId } } } },
        }),
      ).resolves.toBe(3)
    })

    it('should roll back the created order when stock runs out before the stock update', async () => {
      const prisma = getPrisma()
      const productId = await createProduct({ inStock: 1 })

      // NO KEY UPDATE lets the order and its items be written, then blocks the stock update.
      const { request } = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR NO KEY UPDATE`
        const request = order(productId)
        await waitForBlockedStockUpdate()
        await tx.product.update({
          where: { id: productId },
          data: { inStock: 0 },
        })
        return { request }
      })
      const response = await request

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'INSUFFICIENT_STOCK' },
      })
      await expect(
        prisma.orderItem.count({ where: { productId } }),
      ).resolves.toBe(0)
    })

    it('should keep the order snapshot after the product changes', async () => {
      const prisma = getPrisma()
      const productId = await createProduct({
        name: 'Original',
        gbpMinor: 1000,
        category: 'furniture',
      })
      const created = await order(productId, 2)
      const { id } = (await created.json()) as { id: string }

      await prisma.product.update({
        where: { id: productId },
        data: { name: 'Renamed', gbpMinor: 1, category: 'electronics' },
      })
      const details = await get(`/orders/${id}`)

      expect(await details.json()).toMatchObject({
        subtotalMinor: 2000,
        vatMinor: 400,
        totalMinor: 2400,
        items: [
          {
            productName: 'Original',
            category: 'furniture',
            unitPriceMinor: 1000,
            lineTotalMinor: 2400,
          },
        ],
      })
    })
  },
)
