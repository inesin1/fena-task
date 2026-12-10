import { expect, it } from 'vitest'
import { expireOverdueOrders } from '../orders/index.js'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'order expiration with PostgreSQL',
  ({
    getPrisma,
    get,
    post,
    createOrder,
    createProduct,
    getCustomerCounts,
    customerEmail,
  }) => {
    it('should commit expiration before returning conflict, including after a failed attempt', async () => {
      const prisma = getPrisma()
      for (const failFirst of [false, true]) {
        const orderId = await createOrder()
        const before = await getCustomerCounts()
        const path = `/orders/${orderId}/payments`
        if (failFirst)
          expect(
            (await post(path, { simulatedResult: 'failure' })).status,
          ).toBe(201)
        await prisma.order.update({
          where: { id: orderId },
          data: { expiresAt: new Date(Date.now() - 60_000) },
        })

        const expired = await post(path, { simulatedResult: 'success' })
        expect(expired.status).toBe(409)
        expect(await expired.json()).toMatchObject({
          error: { code: 'ORDER_EXPIRED' },
        })
        const details = await get(`/orders/${orderId}`)
        expect(await details.json()).toMatchObject({
          status: 'expired',
          paymentStatus: 'expired',
          payments: [{ status: failFirst ? 'failed' : 'expired' }],
        })
        await expect(getCustomerCounts()).resolves.toEqual({
          ...before,
          abandonedOrdersCount: before.abandonedOrdersCount + 1,
        })
      }
    })

    it('should expire at the deadline, preserves failed attempts and leaves paid orders unchanged', async () => {
      const prisma = getPrisma()
      const deadline = new Date('2000-01-01T00:00:00.000Z')
      const pendingOrderId = await createOrder()
      const failedOrderId = await createOrder()
      const paidOrderId = await createOrder()
      const orders = [pendingOrderId, failedOrderId, paidOrderId]
      const before = await getCustomerCounts()

      expect(
        (
          await post(`/orders/${failedOrderId}/payments`, {
            simulatedResult: 'failure',
          })
        ).status,
      ).toBe(201)
      expect(
        (
          await post(`/orders/${paidOrderId}/payments`, {
            simulatedResult: 'success',
          })
        ).status,
      ).toBe(201)
      await prisma.order.updateMany({
        where: { id: { in: orders } },
        data: { expiresAt: deadline },
      })

      await expect(
        expireOverdueOrders(prisma, new Date(deadline.getTime() - 1)),
      ).resolves.toEqual({
        expiredCount: 0,
      })
      const results = await Promise.all([
        expireOverdueOrders(prisma, deadline),
        expireOverdueOrders(prisma, deadline),
      ])
      expect(
        results.reduce((count, result) => count + result.expiredCount, 0),
      ).toBe(2)
      await expect(getCustomerCounts()).resolves.toEqual({
        completedOrdersCount: before.completedOrdersCount + 1,
        abandonedOrdersCount: before.abandonedOrdersCount + 2,
      })

      await expect(
        prisma.order.findUniqueOrThrow({ where: { id: pendingOrderId } }),
      ).resolves.toMatchObject({
        status: 'expired',
        paymentStatus: 'expired',
      })
      await expect(
        prisma.payment.findMany({ where: { orderId: pendingOrderId } }),
      ).resolves.toMatchObject([{ status: 'expired' }])
      await expect(
        prisma.order.findUniqueOrThrow({ where: { id: failedOrderId } }),
      ).resolves.toMatchObject({
        status: 'expired',
        paymentStatus: 'expired',
      })
      await expect(
        prisma.payment.findMany({ where: { orderId: failedOrderId } }),
      ).resolves.toMatchObject([{ status: 'failed' }])
      await expect(
        prisma.order.findUniqueOrThrow({ where: { id: paidOrderId } }),
      ).resolves.toMatchObject({
        status: 'paid',
        paymentStatus: 'succeeded',
        expiresAt: deadline,
      })
      await expect(expireOverdueOrders(prisma, deadline)).resolves.toEqual({
        expiredCount: 0,
      })
    })

    it('should return reserved stock, including partial backorders, on expiration', async () => {
      const prisma = getPrisma()
      const regularId = await createProduct({ inStock: 3 })
      const backorderId = await createProduct({
        inStock: 2,
        allowSellingWhenOutOfStock: true,
      })
      const created = await post('/orders', {
        email: customerEmail,
        items: [
          { productId: regularId, quantity: 2 },
          { productId: backorderId, quantity: 5 },
        ],
      })
      const { id } = (await created.json()) as { id: string }
      const deadline = new Date('2000-01-01T00:00:00.000Z')
      await prisma.order.update({
        where: { id },
        data: { expiresAt: deadline },
      })

      await expect(
        prisma.orderItem.findMany({
          where: { orderId: id },
          select: { productId: true, reservedQuantity: true },
        }),
      ).resolves.toEqual(
        expect.arrayContaining([
          { productId: regularId, reservedQuantity: 2 },
          { productId: backorderId, reservedQuantity: 2 },
        ]),
      )
      await expireOverdueOrders(prisma, deadline)
      await expireOverdueOrders(prisma, deadline)

      const stock = await prisma.product.findMany({
        where: { id: { in: [regularId, backorderId] } },
        select: { id: true, inStock: true },
      })
      expect(stock).toEqual(
        expect.arrayContaining([
          { id: regularId, inStock: 3 },
          { id: backorderId, inStock: 2 },
        ]),
      )
    })

    it('should drain a backlog larger than one batch in a single sweep', async () => {
      const prisma = getPrisma()
      const deadline = new Date('2000-01-01T00:00:00.000Z')
      const template = await prisma.order.findUniqueOrThrow({
        where: { id: await createOrder() },
        omit: { id: true, createdAt: true, updatedAt: true },
      })
      await prisma.order.createMany({
        data: Array.from({ length: 150 }, () => ({
          ...template,
          expiresAt: deadline,
        })),
      })

      const result = await expireOverdueOrders(prisma, deadline)

      expect(result.expiredCount).toBeGreaterThanOrEqual(150)
      await expect(
        prisma.order.count({
          where: { status: 'pending', expiresAt: { lte: deadline } },
        }),
      ).resolves.toBe(0)
    })
  },
)
