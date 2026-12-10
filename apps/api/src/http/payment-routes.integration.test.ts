import { expect, it } from 'vitest'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'payment routes with PostgreSQL',
  ({ getPrisma, post, createOrder, getCustomerCounts }) => {
    it('should replay a failed payment with the same key and rejects reuse for a different result', async () => {
      const prisma = getPrisma()
      const orderId = await createOrder()
      const before = await getCustomerCounts()
      const path = `/orders/${orderId}/payments`
      const first = await post(
        path,
        { simulatedResult: 'failure' },
        'failed-attempt',
      )
      const replay = await post(
        path,
        { simulatedResult: 'failure' },
        'failed-attempt',
      )
      const conflicting = await post(
        path,
        { simulatedResult: 'success' },
        'failed-attempt',
      )

      expect([first.status, replay.status, conflicting.status]).toEqual([
        201, 200, 409,
      ])
      const result = (await first.json()) as { payment: object }
      expect(result).toMatchObject({
        payment: { status: 'failed' },
        order: { paymentStatus: 'pending' },
      })
      expect(result.payment).not.toHaveProperty('idempotencyKey')
      expect(await replay.json()).toEqual(result)
      expect(await conflicting.json()).toMatchObject({
        error: { code: 'IDEMPOTENCY_KEY_CONFLICT' },
      })
      await expect(prisma.payment.count({ where: { orderId } })).resolves.toBe(
        1,
      )
      await expect(getCustomerCounts()).resolves.toEqual(before)
    })

    it('should commit one successful payment and one notification under concurrent requests', async () => {
      const prisma = getPrisma()
      const orderId = await createOrder()
      const before = await getCustomerCounts()
      const pay = () =>
        post(`/orders/${orderId}/payments`, { simulatedResult: 'success' })
      const responses = await Promise.all([pay(), pay(), pay()])

      expect(responses.map(({ status }) => status).sort()).toEqual([
        200, 200, 201,
      ])
      await expect(
        prisma.payment.count({ where: { orderId, status: 'succeeded' } }),
      ).resolves.toBe(1)
      await expect(
        prisma.notification.count({ where: { orderId } }),
      ).resolves.toBe(1)
      await expect(getCustomerCounts()).resolves.toEqual({
        ...before,
        completedOrdersCount: before.completedOrdersCount + 1,
      })
    })

    it('should reject a failed payment for a paid order', async () => {
      const orderId = await createOrder()
      const path = `/orders/${orderId}/payments`
      expect((await post(path, { simulatedResult: 'success' })).status).toBe(
        201,
      )

      const response = await post(path, { simulatedResult: 'failure' })

      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({
        error: { code: 'ORDER_NOT_PENDING' },
      })
    })
  },
)
