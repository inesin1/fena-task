import type { ValidatedCoupon } from '@fena/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { OrderCreationError } from './types.js'

// Unknown, foreign and expired codes share one error so codes cannot be probed.
export async function findValidCoupon(
  tx: Prisma.TransactionClient,
  customerId: string,
  code: string,
) {
  const coupon = await tx.discountCoupon.findUnique({
    where: { customerId_code: { customerId, code } },
  })
  if (!coupon || coupon.expired) {
    throw new OrderCreationError('INVALID_COUPON', `Invalid coupon: ${code}`)
  }
  return coupon
}

export async function validateCoupon(
  tx: Prisma.TransactionClient,
  input: { email: string; code: string },
): Promise<ValidatedCoupon> {
  const customer = await tx.customer.findUnique({
    where: { email: input.email },
  })
  if (!customer) {
    throw new OrderCreationError(
      'UNKNOWN_CUSTOMER',
      `Unknown customer email: ${input.email}`,
    )
  }
  const { code, discountPercentage, category } = await findValidCoupon(
    tx,
    customer.id,
    input.code,
  )
  return { code, discountPercentage, category }
}
