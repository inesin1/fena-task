import { skipToken, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { Checkout } from './Checkout'
import { OrderDetails } from './OrderDetails'
import { OrderList } from './OrderList'
import { ErrorMessage } from './ui'

interface CustomerSignInProps {
  isPending: boolean
  error: Error | null
  onSubmit: (email: string) => void
}

function CustomerSignIn({ isPending, error, onSubmit }: CustomerSignInProps) {
  const [email, setEmail] = useState('')

  return (
    <main className="panel sign-in">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(email.trim().toLowerCase())
        }}
      >
        <h2>Authorization</h2>
        <p className="hint">
          We use the delivery country and currency stored in your profile.
        </p>
        <div className="field">
          <label htmlFor="email">Customer email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="yourname@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <ErrorMessage error={error} />
        <button
          type="submit"
          className="button button-primary button-block sign-in-submit"
          disabled={isPending}
        >
          {isPending ? 'Looking up customer…' : 'Continue'}
        </button>
      </form>
    </main>
  )
}

export function App() {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const customer = useQuery({
    queryKey: ['customer', submittedEmail],
    queryFn: submittedEmail ? () => api.customer(submittedEmail) : skipToken,
  })

  function changeCustomer() {
    setSubmittedEmail(null)
    setSelectedOrderId(null)
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <p className="eyebrow">Fena engineering assessment</p>
          <h1>Orders</h1>
        </div>
        {customer.data && (
          <div className="customer-bar">
            <span>
              <strong>{customer.data.name}</strong>
              <span className="muted">
                {customer.data.email} · delivers to{' '}
                {customer.data.deliveryCountry} · pays in{' '}
                {customer.data.orderCurrency}
              </span>
            </span>
            <button type="button" className="button" onClick={changeCustomer}>
              Logout
            </button>
          </div>
        )}
      </header>
      {customer.data ? (
        <main className="layout" key={customer.data.id}>
          <Checkout
            customer={customer.data}
            onOrderCreated={(order) => setSelectedOrderId(order.id)}
          />
          <OrderList
            customerEmail={customer.data.email}
            selectedId={selectedOrderId}
            onSelect={setSelectedOrderId}
          />
          {selectedOrderId && (
            <OrderDetails
              key={selectedOrderId}
              orderId={selectedOrderId}
              onClose={() => setSelectedOrderId(null)}
            />
          )}
        </main>
      ) : (
        <CustomerSignIn
          isPending={customer.isFetching}
          error={customer.error}
          onSubmit={setSubmittedEmail}
        />
      )}
    </div>
  )
}
