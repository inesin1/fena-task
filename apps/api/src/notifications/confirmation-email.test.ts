import { describe, expect, it, vi } from 'vitest'
import {
  EmailDeliveryError,
  renderConfirmationEmail,
  SimulatedEmailProvider,
  type ConfirmationEmailSnapshot,
} from './confirmation-email.js'
import { getRetryDelay } from './deliver-notifications.js'

const snapshot: ConfirmationEmailSnapshot = {
  id: 'order-1',
  customerEmail: 'alice@example.com',
  deliveryCountry: 'GB',
  currency: 'GBP',
  subtotalMinor: 2000,
  discountMinor: 200,
  couponCode: 'FURNITURE10',
  couponPercentage: 10,
  vatMinor: 360,
  vatRateBasisPoints: 2000,
  totalMinor: 2160,
  items: [
    {
      productName: 'Oak Dining Chair',
      quantity: 2,
      unitPriceMinor: 1000,
      lineSubtotalMinor: 2000,
    },
  ],
}

describe('confirmation notifications', () => {
  it('should render the order details', () => {
    const { subject, text } = renderConfirmationEmail(snapshot)

    expect(subject).toBe('Order order-1 confirmed')
    expect(text).toBe(
      [
        'Thank you for your order order-1.',
        '',
        '2 x Oak Dining Chair @ £10.00: £20.00',
        '',
        'Subtotal: £20.00',
        'Discount (FURNITURE10, 10%): -£2.00',
        'VAT (GB 20%): £3.60',
        'Total paid: £21.60',
      ].join('\n'),
    )
  })

  it('should omit the discount line without a coupon', () => {
    const { text } = renderConfirmationEmail({
      ...snapshot,
      couponCode: null,
      couponPercentage: null,
      discountMinor: 0,
    })

    expect(text).not.toContain('Discount')
  })

  it('should use bounded exponential retry delays', () => {
    expect(getRetryDelay(1)).toBe(30_000)
    expect(getRetryDelay(2)).toBe(60_000)
    expect(getRetryDelay(5)).toBe(480_000)
    expect(getRetryDelay(100)).toBe(900_000)
  })

  it('should simulate temporary and permanent delivery failures', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    await expect(
      new SimulatedEmailProvider('success').send(snapshot, 'delivery'),
    ).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('delivery'),
    )
    log.mockRestore()
    await expect(
      new SimulatedEmailProvider('temporary').send(snapshot, 'delivery'),
    ).rejects.toMatchObject({
      temporary: true,
    })
    await expect(
      new SimulatedEmailProvider('permanent').send(snapshot, 'delivery'),
    ).rejects.toMatchObject({
      temporary: false,
    })
  })

  it('should distinguish temporary and permanent delivery errors', () => {
    expect(new EmailDeliveryError('retry', true).temporary).toBe(true)
    expect(new EmailDeliveryError('stop', false).temporary).toBe(false)
  })
})
