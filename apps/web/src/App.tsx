import { skipToken, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { Checkout } from './features/checkout/Checkout'
import { CustomerBar } from './features/customer/CustomerBar'
import { CustomerSignIn } from './features/customer/CustomerSignIn'
import { OrderDetailsDialog } from './features/orders/OrderDetailsDialog'
import { OrderList } from './features/orders/OrderList'

export function App() {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const customer = useQuery({
    queryKey: ['customer', submittedEmail],
    queryFn: submittedEmail ? () => api.customer(submittedEmail) : skipToken,
  })

  function logout() {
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
          <CustomerBar customer={customer.data} onLogout={logout} />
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
            <OrderDetailsDialog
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
