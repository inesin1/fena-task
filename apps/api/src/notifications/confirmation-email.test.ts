import { describe, expect, it, vi } from 'vitest'
import {
  EmailDeliveryError,
  SimulatedEmailProvider,
  type ConfirmationEmailSnapshot,
} from './confirmation-email.js'
import { getRetryDelay } from './deliver-notifications.js'

const snapshot: ConfirmationEmailSnapshot = {
  orderId: 'order-1',
  customerEmail: 'alice@example.com',
  currency: 'GBP',
  subtotalMinor: 1000,
  discountMinor: 100,
  vatMinor: 180,
  totalMinor: 1080,
  items: [
    {
      productName: 'Oak Dining Chair',
      quantity: 1,
      unitPriceMinor: 1000,
      lineTotalMinor: 1080,
    },
  ],
}

describe('confirmation notifications', () => {
  it('uses bounded exponential retry delays', () => {
    expect(getRetryDelay(1)).toBe(30_000)
    expect(getRetryDelay(2)).toBe(60_000)
    expect(getRetryDelay(5)).toBe(480_000)
    expect(getRetryDelay(100)).toBe(900_000)
  })

  it('simulates temporary and permanent delivery failures', async () => {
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

  it('distinguishes temporary and permanent delivery errors', () => {
    expect(new EmailDeliveryError('retry', true).temporary).toBe(true)
    expect(new EmailDeliveryError('stop', false).temporary).toBe(false)
  })
})
