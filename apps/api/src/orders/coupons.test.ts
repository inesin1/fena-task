import { describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { validateCoupon } from './index.js'

const email = 'alice@example.com'

function buildCoupon(
  overrides: { expired?: boolean; category?: string | null } = {},
) {
  return {
    id: 'coupon-1',
    code: 'FURNITURE10',
    expired: false,
    discountPercentage: 10,
    category: 'furniture',
    customerId: 'customer-1',
    ...overrides,
  }
}

function mockDatabase(coupon: ReturnType<typeof buildCoupon> | null) {
  const findCoupon = vi.fn().mockResolvedValue(coupon)
  const database = {
    customer: { findUnique: vi.fn().mockResolvedValue({ id: 'customer-1' }) },
    discountCoupon: { findUnique: findCoupon },
  } as unknown as PrismaClient
  return { database, findCoupon }
}

describe('validateCoupon', () => {
  it('should return the discount of a valid coupon owned by the customer', async () => {
    const { database, findCoupon } = mockDatabase(buildCoupon())

    const result = await validateCoupon(database, {
      email,
      code: 'FURNITURE10',
    })

    expect(result).toEqual({
      code: 'FURNITURE10',
      discountPercentage: 10,
      category: 'furniture',
    })
    expect(findCoupon).toHaveBeenCalledWith({
      where: {
        customerId_code: { customerId: 'customer-1', code: 'FURNITURE10' },
      },
    })
  })

  it.each([
    { name: 'an expired coupon', coupon: buildCoupon({ expired: true }) },
    { name: 'an unknown or foreign coupon', coupon: null },
  ])('should reject $name', async ({ coupon }) => {
    const { database } = mockDatabase(coupon)

    await expect(
      validateCoupon(database, { email, code: 'FURNITURE10' }),
    ).rejects.toMatchObject({
      code: 'INVALID_COUPON',
      message: 'Invalid coupon: FURNITURE10',
    })
  })

  it('should reject an unknown customer before looking up the coupon', async () => {
    const database = {
      customer: { findUnique: vi.fn().mockResolvedValue(null) },
      discountCoupon: { findUnique: vi.fn() },
    } as unknown as PrismaClient

    await expect(
      validateCoupon(database, { email, code: 'FURNITURE10' }),
    ).rejects.toMatchObject({
      code: 'UNKNOWN_CUSTOMER',
    })
  })
})
