import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'coupon validation with PostgreSQL',
  ({ getPrisma, post, customerEmail }) => {
    async function createCoupon(email: string, code: string, expired = false) {
      await getPrisma().discountCoupon.create({
        data: {
          code,
          expired,
          discountPercentage: 20,
          category: 'electronics',
          customer: { connect: { email } },
        },
      })
    }

    it("should return the customer's own active coupon", async () => {
      const code = `OWN-${randomUUID()}`
      await createCoupon(customerEmail, code)

      const response = await post('/coupons/validate', {
        email: customerEmail,
        code,
      })

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({
        code,
        discountPercentage: 20,
        category: 'electronics',
      })
    })

    it('should reject an expired coupon', async () => {
      const code = `OLD-${randomUUID()}`
      await createCoupon(customerEmail, code, true)

      const response = await post('/coupons/validate', {
        email: customerEmail,
        code,
      })

      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({
        error: { code: 'INVALID_COUPON' },
      })
    })

    it('should reject a coupon that belongs to another customer', async () => {
      const prisma = getPrisma()
      const otherEmail = `${randomUUID()}@example.test`
      const code = `FOREIGN-${randomUUID()}`
      await prisma.customer.create({
        data: {
          id: randomUUID(),
          name: 'Other customer',
          email: otherEmail,
          deliveryCountry: 'IE',
          orderCurrency: 'EUR',
        },
      })

      try {
        await createCoupon(otherEmail, code)

        const response = await post('/coupons/validate', {
          email: customerEmail,
          code,
        })

        expect(response.status).toBe(409)
        expect(await response.json()).toMatchObject({
          error: { code: 'INVALID_COUPON' },
        })
      } finally {
        await prisma.customer.delete({ where: { email: otherEmail } })
      }
    })
  },
)
