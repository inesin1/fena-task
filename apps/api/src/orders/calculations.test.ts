import { describe, expect, it } from 'vitest'
import {
  allocateWholeAmount,
  calculateOrderTotals,
  roundPositiveRatio,
} from './calculations.js'

describe('order calculation', () => {
  it('should round discount and VAT using integer half-up arithmetic', () => {
    expect(roundPositiveRatio(1, 2)).toBe(1)
    expect(roundPositiveRatio(1, 3)).toBe(0)
  })

  it('should calculate GB VAT for GBP values', () => {
    expect(calculateOrderTotals(12999, 'GB', 10)).toEqual({
      subtotalMinor: 12999,
      discountMinor: 1300,
      netMinor: 11699,
      vatMinor: 2340,
      totalMinor: 14039,
    })
  })

  it('should calculate IE VAT for EUR values', () => {
    expect(calculateOrderTotals(10000, 'IE', 15)).toEqual({
      subtotalMinor: 10000,
      discountMinor: 1500,
      netMinor: 8500,
      vatMinor: 1955,
      totalMinor: 10455,
    })
  })

  it('should calculate discount on the eligible subtotal and VAT on the net order', () => {
    expect(calculateOrderTotals(1500, 'GB', 10, 500)).toEqual({
      subtotalMinor: 1500,
      discountMinor: 50,
      netMinor: 1450,
      vatMinor: 290,
      totalMinor: 1740,
    })
  })

  it('should reject totals that exceed the safe integer range', () => {
    expect(() =>
      calculateOrderTotals(Number.MAX_SAFE_INTEGER, 'IE', 0),
    ).toThrow('safe integer range')
  })
})

describe('line allocation', () => {
  it('should allocate rounding remainder to the largest fractional share', () => {
    expect(allocateWholeAmount([1, 2, 0], 1)).toEqual([0, 1, 0])
  })

  it('should break ties by line order and skips zero-weight lines', () => {
    expect(allocateWholeAmount([0, 5, 5], 1)).toEqual([0, 1, 0])
  })

  it('should reject a positive amount when all lines have zero weight', () => {
    expect(() => allocateWholeAmount([0, 0], 1)).toThrow('positive weights')
  })
})
