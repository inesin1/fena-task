import type { DeliveryCountry, OrderCurrency } from '@fena/shared'

export interface ConfirmationEmailSnapshot {
  id: string
  customerEmail: string
  deliveryCountry: DeliveryCountry
  currency: OrderCurrency
  subtotalMinor: number
  discountMinor: number
  couponCode: string | null
  couponPercentage: number | null
  vatMinor: number
  vatRateBasisPoints: number
  totalMinor: number
  items: Array<{
    productName: string
    quantity: number
    unitPriceMinor: number
    lineSubtotalMinor: number
  }>
}

const moneyFormats = {
  GBP: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }),
  EUR: new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }),
}

export function renderConfirmationEmail(order: ConfirmationEmailSnapshot) {
  const money = (minor: number) =>
    moneyFormats[order.currency].format(minor / 100)
  const discount = order.couponCode
    ? [
        `Discount (${order.couponCode}, ${order.couponPercentage}%): -${money(order.discountMinor)}`,
      ]
    : []
  const text = [
    `Thank you for your order ${order.id}.`,
    '',
    ...order.items.map(
      (item) =>
        `${item.quantity} x ${item.productName} @ ${money(item.unitPriceMinor)}: ${money(item.lineSubtotalMinor)}`,
    ),
    '',
    `Subtotal: ${money(order.subtotalMinor)}`,
    ...discount,
    `VAT (${order.deliveryCountry} ${order.vatRateBasisPoints / 100}%): ${money(order.vatMinor)}`,
    `Total paid: ${money(order.totalMinor)}`,
  ].join('\n')
  return { subject: `Order ${order.id} confirmed`, text }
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
    const { subject, text } = renderConfirmationEmail(snapshot)
    console.info(
      `Simulated email ${deliveryId} to ${snapshot.customerEmail}\nSubject: ${subject}\n\n${text}`,
    )
  }
}
