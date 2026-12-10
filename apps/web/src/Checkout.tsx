import type {
  CreateOrderRequest,
  Customer,
  Order,
  Product,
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
import { api } from './api'
import { formatMoney } from './format'
import { ErrorMessage, OrderLines, TotalsTable } from './ui'

interface CheckoutProps {
  customer: Customer
  onOrderCreated: (order: Order) => void
}

function maxQuantity(product: Product): number {
  return product.allowSellingWhenOutOfStock ? 999 : product.inStock
}

export function Checkout({ customer, onOrderCreated }: CheckoutProps) {
  const queryClient = useQueryClient()
  const [cart, setCart] = useState(new Map<string, number>())
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState<ValidatedCoupon | null>(null)
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  const validateCoupon = useMutation({
    mutationFn: api.validateCoupon,
    onSuccess: (validated) => {
      setCoupon(validated)
      setCouponInput('')
    },
  })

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

  const createOrder = useMutation({
    mutationFn: api.createOrder,
    onSuccess: (order) => {
      setCart(new Map())
      setCoupon(null)
      void queryClient.invalidateQueries({ queryKey: ['products'] })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      onOrderCreated(order)
    },
  })

  function setQuantity(product: Product, quantity: number) {
    const next = new Map(cart)
    const clamped = Math.min(
      Math.max(Math.trunc(quantity) || 0, 0),
      maxQuantity(product),
    )
    if (clamped) next.set(product.id, clamped)
    else next.delete(product.id)
    setCart(next)
    createOrder.reset()
  }

  const previewIsCurrent =
    orderRequest === debouncedRequest &&
    preview.isSuccess &&
    !preview.isPlaceholderData
  const currency = customer.orderCurrency

  return (
    <section className="panel checkout" aria-labelledby="checkout-title">
      <h2 id="checkout-title">New order</h2>

      {coupon ? (
        <div className="field">
          <span className="field-label">Coupon</span>
          <div className="coupon-applied">
            <span>
              <strong>{coupon.code}</strong> · {coupon.discountPercentage}% off{' '}
              {coupon.category ? `${coupon.category} items` : 'all items'}
            </span>
            <button
              type="button"
              className="button button-ghost"
              onClick={() => setCoupon(null)}
            >
              Remove
            </button>
          </div>
          {!couponApplies && (
            <p className="hint">
              Applies only to {coupon.category} items. Add one to use it.
            </p>
          )}
        </div>
      ) : (
        <form
          className="field"
          onSubmit={(event) => {
            event.preventDefault()
            validateCoupon.mutate({
              email: customer.email,
              code: couponInput.trim(),
            })
          }}
        >
          <label htmlFor="coupon">Coupon code</label>
          <div className="coupon-form">
            <input
              id="coupon"
              placeholder="If you have a coupon, enter it here"
              value={couponInput}
              onChange={(event) => {
                setCouponInput(event.target.value)
                validateCoupon.reset()
              }}
            />
            <button
              type="submit"
              className="button"
              disabled={!couponInput.trim() || validateCoupon.isPending}
            >
              {validateCoupon.isPending ? 'Checking…' : 'Apply'}
            </button>
          </div>
          <ErrorMessage error={validateCoupon.error} />
        </form>
      )}

      <h3>Products</h3>
      {products.isPending && <p className="hint">Loading products…</p>}
      <ErrorMessage error={products.error} />
      <ul className="catalog">
        {products.data?.map((product) => {
          const quantity = cart.get(product.id) ?? 0
          const max = maxQuantity(product)
          const price = currency === 'EUR' ? product.eurMinor : product.gbpMinor
          return (
            <li
              key={product.id}
              className={`product ${quantity ? 'product-selected' : ''}`}
            >
              <div className="product-info">
                <strong>{product.name}</strong>
                <span className="muted">{product.shortDescription}</span>
                <span className="product-meta">
                  {product.category && (
                    <span className="tag">{product.category}</span>
                  )}
                  {product.inStock > 0
                    ? `${product.inStock} in stock`
                    : product.allowSellingWhenOutOfStock
                      ? 'Backorder available'
                      : 'Out of stock'}
                </span>
              </div>
              <div className="product-buy">
                <span className="price">
                  {price == null ? '—' : formatMoney(price, currency)}
                </span>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label={`Decrease ${product.name}`}
                    disabled={!quantity}
                    onClick={() => setQuantity(product, quantity - 1)}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={max}
                    aria-label={`${product.name} quantity`}
                    value={quantity}
                    disabled={!max}
                    onChange={(event) =>
                      setQuantity(product, Number(event.target.value))
                    }
                  />
                  <button
                    type="button"
                    aria-label={`Increase ${product.name}`}
                    disabled={quantity >= max}
                    onClick={() => setQuantity(product, quantity + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="preview" aria-live="polite">
        <h3>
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
      </div>

      <ErrorMessage error={createOrder.error} />
      <button
        type="button"
        className="button button-primary button-block"
        disabled={!orderRequest || !previewIsCurrent || createOrder.isPending}
        onClick={() => orderRequest && createOrder.mutate(orderRequest)}
      >
        {createOrder.isPending ? 'Creating order…' : 'Create order'}
      </button>
    </section>
  )
}
