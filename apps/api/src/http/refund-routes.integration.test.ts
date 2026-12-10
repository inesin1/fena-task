import { expect, it } from 'vitest'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'refund routes with PostgreSQL',
  ({ getPrisma, get, post, createOrder, customerEmail, getCustomerCounts }) => {
    it('should reject unpaid and partial refunds', async () => {
      const orderId = await createOrder()
      const path = `/orders/${orderId}/refunds`
      const unpaid = await post(path)
      expect(unpaid.status).toBe(409)
      await expect(unpaid.json()).resolves.toMatchObject({
        error: { code: 'REFUND_NOT_AVAILABLE' },
      })

      expect(
        (
          await post(`/orders/${orderId}/payments`, {
            simulatedResult: 'success',
          })
        ).status,
      ).toBe(201)
      const partial = await post(path, { amountMinor: 1 })
      expect(partial.status).toBe(400)
      await expect(
        getPrisma().refund.count({ where: { orderId } }),
      ).resolves.toBe(0)
    })

    it('should commit one full refund under concurrent requests and keeps prior payments replayable', async () => {
      const prisma = getPrisma()
      const orderId = await createOrder()
      const pay = (key?: string) =>
        post(`/orders/${orderId}/payments`, { simulatedResult: 'success' }, key)
      expect((await pay('original-payment')).status).toBe(201)
      const paid = await getCustomerCounts()

      const refund = () => post(`/orders/${orderId}/refunds`)
      const responses = await Promise.all([refund(), refund(), refund()])
      expect(responses.map(({ status }) => status).sort()).toEqual([
        200, 200, 201,
      ])
      await expect(prisma.refund.count({ where: { orderId } })).resolves.toBe(1)
      await expect(
        prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
      ).resolves.toMatchObject({
        status: 'refunded',
        paymentStatus: 'succeeded',
      })
      await expect(getCustomerCounts()).resolves.toEqual({
        ...paid,
        completedOrdersCount: paid.completedOrdersCount - 1,
      })

      expect((await pay()).status).toBe(409)
      expect((await pay('original-payment')).status).toBe(200)

      const list = await get(
        `/orders?customerEmail=${customerEmail}&status=refunded&limit=1`,
      )
      expect(await list.json()).toMatchObject({
        total: 1,
        pages: 1,
        items: [{ id: orderId }],
      })
    })
  },
)
