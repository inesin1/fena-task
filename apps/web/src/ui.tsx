import type { OrderPreview } from '@fena/shared'
import { formatMoney } from './format'

const vatRates = { GB: 20, IE: 23 }

export function StatusBadge({
  label,
  value,
}: {
  label?: string
  value: string
}) {
  return (
    <span className={`badge badge-${value}`}>
      {label && <span className="badge-label">{label}</span>}
      {value}
    </span>
  )
}

export function ErrorMessage({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <p className="alert alert-error" role="alert">
      {error.message}
    </p>
  )
}

export function TotalsTable({ order }: { order: OrderPreview }) {
  const { currency } = order
  return (
    <dl className="totals">
      <dt>Subtotal</dt>
      <dd>{formatMoney(order.subtotalMinor, currency)}</dd>
      <dt>
        Discount
        {order.couponCode && (
          <span className="muted">
            {' '}
            ({order.couponCode}, {order.couponPercentage}%)
          </span>
        )}
      </dt>
      <dd>
        {order.discountMinor
          ? `−${formatMoney(order.discountMinor, currency)}`
          : formatMoney(0, currency)}
      </dd>
      <dt>
        VAT{' '}
        <span className="muted">
          ({order.deliveryCountry} {vatRates[order.deliveryCountry]}%)
        </span>
      </dt>
      <dd>{formatMoney(order.vatMinor, currency)}</dd>
      <dt className="totals-grand">Total</dt>
      <dd className="totals-grand">
        {formatMoney(order.totalMinor, currency)}
      </dd>
    </dl>
  )
}

export function OrderLines({ order }: { order: OrderPreview }) {
  return (
    <ul className="lines">
      {order.items.map((item) => (
        <li key={item.productId}>
          <span>
            {item.productName}{' '}
            <span className="muted">
              {item.quantity} ×{' '}
              {formatMoney(item.unitPriceMinor, order.currency)}
            </span>
          </span>
          <span>{formatMoney(item.lineSubtotalMinor, order.currency)}</span>
        </li>
      ))}
    </ul>
  )
}
