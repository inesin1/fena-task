import type { DeliveryCountry } from '@fena/shared'
import type { CalculatedOrderTotals } from './types.js'

export function roundPositiveRatio(
  numerator: number,
  denominator: number,
): number {
  if (!Number.isSafeInteger(numerator) || numerator < 0) {
    throw new Error('Numerator must be a non-negative safe integer')
  }
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error('Denominator must be a positive safe integer')
  }
  return roundPositiveBigIntRatio(BigInt(numerator), BigInt(denominator))
}

function roundPositiveBigIntRatio(
  numerator: bigint,
  denominator: bigint,
): number {
  const quotient = (numerator + denominator / 2n) / denominator
  if (quotient > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Rounded amount exceeds the safe integer range')
  }
  return Number(quotient)
}

function getVatRateBasisPoints(country: DeliveryCountry): number {
  if (country === 'GB') return 2000
  if (country === 'IE') return 2300
  throw new Error(`Unsupported delivery country: ${country}`)
}

export function calculateOrderTotals(
  subtotalMinor: number,
  country: DeliveryCountry,
  couponPercentage = 0,
  eligibleSubtotalMinor = subtotalMinor,
): CalculatedOrderTotals {
  if (!Number.isSafeInteger(subtotalMinor) || subtotalMinor < 0) {
    throw new Error('Subtotal must be a non-negative safe integer')
  }
  if (
    !Number.isSafeInteger(eligibleSubtotalMinor) ||
    eligibleSubtotalMinor < 0 ||
    eligibleSubtotalMinor > subtotalMinor
  ) {
    throw new Error(
      'Eligible subtotal must be between zero and the order subtotal',
    )
  }
  if (
    !Number.isSafeInteger(couponPercentage) ||
    couponPercentage < 0 ||
    couponPercentage > 100
  ) {
    throw new Error('Coupon percentage must be an integer between 0 and 100')
  }

  const discountMinor = roundPositiveBigIntRatio(
    BigInt(eligibleSubtotalMinor) * BigInt(couponPercentage),
    100n,
  )
  const netMinor = subtotalMinor - discountMinor
  const vatMinor = roundPositiveBigIntRatio(
    BigInt(netMinor) * BigInt(getVatRateBasisPoints(country)),
    10000n,
  )
  const totalMinor = netMinor + vatMinor
  if (!Number.isSafeInteger(totalMinor)) {
    throw new Error('Total amount exceeds the safe integer range')
  }

  return {
    subtotalMinor,
    discountMinor,
    netMinor,
    vatMinor,
    totalMinor,
  }
}

export function allocateWholeAmount(
  weights: number[],
  amount: number,
): number[] {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error('Amount must be a non-negative safe integer')
  }
  for (const weight of weights) {
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new Error('Weights must be non-negative safe integers')
    }
  }

  const weightTotal = weights.reduce((sum, weight) => sum + BigInt(weight), 0n)
  if (amount === 0) return weights.map(() => 0)
  if (weightTotal === 0n)
    throw new Error(
      'Cannot allocate a positive amount without positive weights',
    )

  const allocations = weights.map((weight) => {
    const weightedAmount = BigInt(weight) * BigInt(amount)
    return {
      whole: Number(weightedAmount / weightTotal),
      remainder: weightedAmount % weightTotal,
    }
  })
  const allocatedWhole = allocations.reduce((sum, line) => sum + line.whole, 0)
  const unallocated = amount - allocatedWhole
  const byRemainder = allocations
    .filter((line) => line.remainder > 0n)
    .sort((left, right) => Number(right.remainder - left.remainder))

  for (const line of byRemainder.slice(0, unallocated)) {
    line.whole += 1
  }

  return allocations.map((line) => line.whole)
}
