import type { OrderCurrency } from '@fena/shared'

export interface ConfirmationEmailSnapshot {
  orderId: string
  customerEmail: string
  currency: OrderCurrency
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
  items: Array<{
    productName: string
    quantity: number
    unitPriceMinor: number
    lineTotalMinor: number
  }>
}

export interface ConfirmationEmailProvider {
  send(snapshot: ConfirmationEmailSnapshot, deliveryId: string): Promise<void>
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    public readonly temporary: boolean,
  ) {
    super(message)
    this.name = 'EmailDeliveryError'
  }
}

export class SimulatedEmailProvider implements ConfirmationEmailProvider {
  private readonly failure?: 'temporary' | 'permanent'

  constructor(mode = process.env.EMAIL_FAILURE_MODE ?? 'success') {
    switch (mode) {
      case 'success':
        break
      case 'temporary':
      case 'failure':
      case 'failure-temporary':
        this.failure = 'temporary'
        break
      case 'permanent':
      case 'failure-permanent':
        this.failure = 'permanent'
        break
      default:
        throw new Error(
          'EMAIL_FAILURE_MODE must be success, temporary or permanent',
        )
    }
  }

  async send(snapshot: ConfirmationEmailSnapshot, deliveryId: string) {
    if (this.failure) {
      throw new EmailDeliveryError(
        `Simulated ${this.failure} email failure`,
        this.failure === 'temporary',
      )
    }
    console.info(
      `Simulated confirmation email ${deliveryId} sent to ${snapshot.customerEmail} for order ${snapshot.orderId}`,
    )
  }
}
