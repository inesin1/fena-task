import type {
  CreateOrderRequest,
  Customer,
  Order,
  ValidatedCoupon,
} from '@fena/shared'
import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { api, retryServerErrors } from '../../api'
import { OrderLines, TotalsTable } from '../../components/order-summary'
import { ErrorMessage } from '../../components/ui'
import { CouponField } from './CouponField'
import { ProductCatalog } from './ProductCatalog'
import './checkout.css'

interface CheckoutProps {
  customer: Customer
  onOrderCreated: (order: Order) => void
}

export function Checkout({ customer, onOrderCreated }: CheckoutProps) {
  const queryClient = useQueryClient()
  const [cart, setCart] = useState(new Map<string, number>())
  const [coupon, setCoupon] = useState<ValidatedCoupon | null>(null)
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  // Category coupons stay applied but only count once the cart has a matching item.
  const hasCouponItem =
    products.data?.some(
      (product) =>
        cart.has(product.id) && product.category === coupon?.category,
    ) ?? false
  const couponApplies =
    coupon != null && (coupon.category == null || hasCouponItem)
  const couponCode = couponApplies ? coupon.code : undefined

  const orderRequest = useMemo<CreateOrderRequest | null>(() => {
    if (!cart.size) return null
    return {
      email: customer.email,
      items: Array.from(cart, ([productId, quantity]) => ({
        productId,
        quantity,
      })),
      couponCode,
    }
  }, [customer.email, cart, couponCode])
  const [debouncedRequest] = useDebounce(orderRequest, 300)

  const preview = useQuery({
    queryKey: ['preview', debouncedRequest],
    queryFn: debouncedRequest
      ? () => api.previewOrder(debouncedRequest)
      : skipToken,
    placeholderData: keepPreviousData,
  })

  // One key per click, so retries of the same click cannot create a second order.
  const createOrder = useMutation({
    mutationFn: ({ body, key }: { body: CreateOrderRequest; key: string }) =>
      api.createOrder(body, key),
    retry: retryServerErrors,
    onSuccess: (order) => {
      setCart(new Map())
      setCoupon(null)
      void queryClient.invalidateQueries({ queryKey: ['products'] })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      onOrderCreated(order)
    },
  })

  function setQuantity(productId: string, quantity: number) {
    const next = new Map(cart)
    if (quantity) next.set(productId, quantity)
    else next.delete(productId)
    setCart(next)
    createOrder.reset()
  }

  const previewIsCurrent =
    orderRequest === debouncedRequest &&
    preview.isSuccess &&
    !preview.isPlaceholderData

  return (
    <section className="panel" aria-labelledby="checkout-title">
      <h2 id="checkout-title">New order</h2>

      <CouponField
        customerEmail={customer.email}
        coupon={coupon}
        applies={couponApplies}
        onChange={setCoupon}
      />

      <h3>Products</h3>
      {products.isPending && <p className="hint">Loading products…</p>}
      <ErrorMessage error={products.error} />
      {products.data && (
        <ProductCatalog
          products={products.data}
          currency={customer.orderCurrency}
          cart={cart}
          onQuantityChange={setQuantity}
        />
      )}

      <section
        className="preview"
        aria-labelledby="preview-title"
        aria-live="polite"
      >
        <h3 id="preview-title">
          Order preview{' '}
          {preview.isFetching && <span className="muted">· updating…</span>}
        </h3>
        {!cart.size && <p className="hint">Add at least one product.</p>}
        {orderRequest && preview.isError && (
          <ErrorMessage error={preview.error} />
        )}
        {orderRequest && preview.data && !preview.isError && (
          <>
            <OrderLines order={preview.data} />
            <TotalsTable order={preview.data} />
          </>
        )}
      </section>

      <ErrorMessage error={createOrder.error} />
      <button
        type="button"
        className="button button-primary button-block"
        disabled={!orderRequest || !previewIsCurrent || createOrder.isPending}
        onClick={() =>
          orderRequest &&
          createOrder.mutate({ body: orderRequest, key: crypto.randomUUID() })
        }
      >
        {createOrder.isPending ? 'Creating order…' : 'Create order'}
      </button>
    </section>
  )
}
