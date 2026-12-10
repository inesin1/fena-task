import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api, ApiRequestError, retryServerErrors } from '../../api'
import { OrderLines, TotalsTable } from '../../components/order-summary'
import { ErrorMessage, StatusBadge } from '../../components/ui'
import { formatDate } from '../../lib/format'
import './orders.css'

function useCountdown(expiresAt: string | undefined, active: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  if (!expiresAt) return 0
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000))
}

export function OrderDetailsDialog({
  orderId,
  onClose,
}: {
  orderId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const order = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => api.order(orderId),
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' ? 3000 : false,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['order', orderId] })
    void queryClient.invalidateQueries({ queryKey: ['orders'] })
  }

  // The key is created per click, so automatic retries replay the same attempt.
  const pay = useMutation({
    mutationFn: ({
      result,
      key,
    }: {
      result: 'success' | 'failure'
      key: string
    }) => api.pay(orderId, result, key),
    retry: retryServerErrors,
    onSettled: refresh,
  })
  const refund = useMutation({
    mutationFn: () => api.refund(orderId),
    retry: retryServerErrors,
    onSettled: refresh,
  })

  const data = order.data
  const isPending = data?.status === 'pending'
  const secondsLeft = useCountdown(data?.expiresAt, isPending)
  const canPay = isPending && secondsLeft > 0
  const busy = pay.isPending || refund.isPending
  const lastPayment = pay.data?.payment

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="details-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="panel">
        <div className="panel-header">
          <h2 id="details-title">Order details</h2>
          <button
            type="button"
            className="button button-ghost"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {order.isPending && <p className="hint">Loading order…</p>}
        {order.error instanceof ApiRequestError &&
        order.error.status === 404 ? (
          <p className="alert alert-error" role="alert">
            Order not found.
          </p>
        ) : (
          <ErrorMessage error={order.error} />
        )}

        {data && (
          <>
            <p className="order-id muted">#{data.id}</p>
            <div className="order-row-badges">
              <StatusBadge label="order" value={data.status} />
              <StatusBadge label="payment" value={data.paymentStatus} />
            </div>

            <dl className="facts">
              <dt>Customer</dt>
              <dd>{data.customerEmail}</dd>
              <dt>Created</dt>
              <dd>{formatDate(data.createdAt)}</dd>
              {isPending && (
                <>
                  <dt>Expires in</dt>
                  <dd>
                    {secondsLeft > 0
                      ? `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`
                      : 'Expiring…'}
                  </dd>
                </>
              )}
              {data.paidAt && (
                <>
                  <dt>Paid</dt>
                  <dd>{formatDate(data.paidAt)}</dd>
                </>
              )}
              {data.refundedAt && (
                <>
                  <dt>Refunded</dt>
                  <dd>{formatDate(data.refundedAt)}</dd>
                </>
              )}
            </dl>

            <h3>Items</h3>
            <OrderLines order={data} />
            <TotalsTable order={data} />

            <div className="actions" aria-live="polite">
              {canPay && (
                <>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() =>
                      pay.mutate({
                        result: 'success',
                        key: crypto.randomUUID(),
                      })
                    }
                  >
                    Simulate successful payment
                  </button>
                  <button
                    type="button"
                    className="button button-danger"
                    disabled={busy}
                    onClick={() =>
                      pay.mutate({
                        result: 'failure',
                        key: crypto.randomUUID(),
                      })
                    }
                  >
                    Simulate failed payment
                  </button>
                </>
              )}
              {data.status === 'paid' && (
                <button
                  type="button"
                  className="button button-danger"
                  disabled={busy}
                  onClick={() => refund.mutate()}
                >
                  {refund.isPending ? 'Refunding…' : 'Refund in full'}
                </button>
              )}
              {pay.isPending && (
                <span className="muted">Processing payment…</span>
              )}
            </div>
            {lastPayment?.status === 'failed' && isPending && (
              <p className="alert alert-warning">
                Payment attempt {lastPayment.attemptNumber} failed. The order
                stays pending and can be paid again before it expires.
              </p>
            )}
            <ErrorMessage error={pay.error ?? refund.error} />

            {data.payments.length > 0 && (
              <>
                <h3>Payment attempts</h3>
                <ul className="history">
                  {data.payments.map((payment) => (
                    <li key={payment.id}>
                      <span>Attempt {payment.attemptNumber}</span>
                      <span className="muted">
                        {payment.completedAt
                          ? formatDate(payment.completedAt)
                          : '—'}
                      </span>
                      <StatusBadge value={payment.status} />
                    </li>
                  ))}
                </ul>
              </>
            )}

            {data.refunds.length > 0 && (
              <>
                <h3>Refund</h3>
                <ul className="history">
                  {data.refunds.map((item) => (
                    <li key={item.id}>
                      <span>Full refund</span>
                      <span className="muted">
                        {item.completedAt ? formatDate(item.completedAt) : '—'}
                      </span>
                      <StatusBadge value={item.status} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}
