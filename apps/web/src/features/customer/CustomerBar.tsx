import type { Customer } from '@fena/shared'
import './customer.css'

interface CustomerBarProps {
  customer: Customer
  onLogout: () => void
}

export function CustomerBar({ customer, onLogout }: CustomerBarProps) {
  return (
    <div className="customer-bar">
      <span>
        <strong>{customer.name}</strong>
        <span className="muted">
          {customer.email} · delivers to {customer.deliveryCountry} · pays in{' '}
          {customer.orderCurrency}
        </span>
      </span>
      <button type="button" className="button" onClick={onLogout}>
        Logout
      </button>
    </div>
  )
}
