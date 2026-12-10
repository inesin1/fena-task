import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "./api";
import { formatDate, formatMoney } from "./format";
import { ErrorMessage, StatusBadge } from "./ui";

const limit = 10;

interface OrderListProps {
  customerEmail?: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function OrderList({ customerEmail, selectedId, onSelect }: OrderListProps) {
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", { customerEmail, page }],
    queryFn: () => api.orders({ page, limit, customerEmail }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.items.some((order) => order.status === "pending") ? 5000 : false,
  });

  return (
    <section className="panel" aria-labelledby="orders-title">
      <div className="panel-header">
        <h2 id="orders-title">{customerEmail ? "Customer orders" : "All orders"}</h2>
        {orders.isFetching && <span className="muted">Refreshing…</span>}
      </div>
      {customerEmail && <p className="hint">{customerEmail}</p>}
      {orders.isPending && <p className="hint">Loading orders…</p>}
      <ErrorMessage error={orders.error} />
      {orders.data && !orders.data.total && <p className="hint">No orders yet.</p>}

      <ul className="order-list">
        {orders.data?.items.map((order) => (
          <li key={order.id}>
            <button
              type="button"
              className={`order-row ${order.id === selectedId ? "order-row-selected" : ""}`}
              aria-pressed={order.id === selectedId}
              onClick={() => onSelect(order.id)}
            >
              <span className="order-row-main">
                <strong>{formatMoney(order.totalMinor, order.currency)}</strong>
                <span className="muted">
                  {formatDate(order.createdAt)} · {order.customerEmail}
                </span>
              </span>
              <span className="order-row-badges">
                <StatusBadge value={order.status} />
                <StatusBadge label="payment" value={order.paymentStatus} />
              </span>
            </button>
          </li>
        ))}
      </ul>

      {orders.data && orders.data.pages > 1 && (
        <nav className="pagination" aria-label="Order pages">
          <button
            type="button"
            className="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span className="muted">
            Page {orders.data.page} of {orders.data.pages}
          </span>
          <button
            type="button"
            className="button"
            disabled={page >= orders.data.pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
