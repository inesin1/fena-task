import { skipToken, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useDebounce } from "use-debounce";
import { api } from "./api";
import { Checkout } from "./Checkout";
import { OrderDetails } from "./OrderDetails";
import { OrderList } from "./OrderList";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function App() {
  const [email, setEmail] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [debouncedEmail] = useDebounce(email.trim().toLowerCase(), 400);
  const lookupEmail = emailPattern.test(debouncedEmail) ? debouncedEmail : null;

  const customer = useQuery({
    queryKey: ["customer", lookupEmail],
    queryFn: lookupEmail ? () => api.customer(lookupEmail) : skipToken,
  });
  const customerEmail = lookupEmail ? customer.data?.email : undefined;

  return (
    <div className="app">
      <header className="app-header">
        <p className="eyebrow">Fena engineering assessment</p>
        <h1>Orders</h1>
      </header>
      <main className="layout">
        <Checkout
          email={email}
          onEmailChange={setEmail}
          customer={customer}
          onOrderCreated={(order) => setSelectedOrderId(order.id)}
        />
        <div className="stack">
          {selectedOrderId && (
            <OrderDetails
              key={selectedOrderId}
              orderId={selectedOrderId}
              onClose={() => setSelectedOrderId(null)}
            />
          )}
          <OrderList
            key={customerEmail ?? "all"}
            customerEmail={customerEmail}
            selectedId={selectedOrderId}
            onSelect={setSelectedOrderId}
          />
        </div>
      </main>
    </div>
  );
}
