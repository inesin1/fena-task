import type { CreateOrderRequest, Customer, Order, Product } from "@fena/shared";
import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useDebounce } from "use-debounce";
import { api } from "./api";
import { formatMoney } from "./format";
import { ErrorMessage, OrderLines, TotalsTable } from "./ui";

interface CheckoutProps {
  email: string;
  onEmailChange: (email: string) => void;
  customer: UseQueryResult<Customer, Error>;
  onOrderCreated: (order: Order) => void;
}

function maxQuantity(product: Product): number {
  return product.allowSellingWhenOutOfStock ? 999 : product.inStock;
}

export function Checkout({ email, onEmailChange, customer, onOrderCreated }: CheckoutProps) {
  const queryClient = useQueryClient();
  const [cart, setCart] = useState(new Map<string, number>());
  const [couponCode, setCouponCode] = useState("");
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });

  const customerEmail = customer.data?.email;
  const orderRequest = useMemo<CreateOrderRequest | null>(() => {
    if (!customerEmail || !cart.size) return null;
    return {
      email: customerEmail,
      items: Array.from(cart, ([productId, quantity]) => ({ productId, quantity })),
      couponCode: couponCode.trim() || undefined,
    };
  }, [customerEmail, cart, couponCode]);
  const [debouncedRequest] = useDebounce(orderRequest, 300);

  const preview = useQuery({
    queryKey: ["preview", debouncedRequest],
    queryFn: debouncedRequest ? () => api.previewOrder(debouncedRequest) : skipToken,
    placeholderData: keepPreviousData,
  });

  const createOrder = useMutation({
    mutationFn: api.createOrder,
    onSuccess: (order) => {
      setCart(new Map());
      setCouponCode("");
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      onOrderCreated(order);
    },
  });

  function setQuantity(product: Product, quantity: number) {
    const next = new Map(cart);
    const clamped = Math.min(Math.max(Math.trunc(quantity) || 0, 0), maxQuantity(product));
    if (clamped) next.set(product.id, clamped);
    else next.delete(product.id);
    setCart(next);
    createOrder.reset();
  }

  const previewIsCurrent =
    orderRequest === debouncedRequest && preview.isSuccess && !preview.isPlaceholderData;
  const currency = customer.data?.orderCurrency;

  return (
    <section className="panel checkout" aria-labelledby="checkout-title">
      <h2 id="checkout-title">New order</h2>

      <div className="field">
        <label htmlFor="email">Customer email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="alice@example.com"
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
        />
        {customer.isFetching && <p className="hint">Looking up customer…</p>}
        {customer.data && (
          <p className="hint hint-ok">
            {customer.data.name} · delivers to {customer.data.deliveryCountry} · pays in{" "}
            {customer.data.orderCurrency}
          </p>
        )}
        {customer.isError && !customer.isFetching && <ErrorMessage error={customer.error} />}
        {!email && (
          <p className="hint">Seeded customers: alice@example.com (GB) and sean@example.com (IE).</p>
        )}
      </div>

      <div className="field">
        <label htmlFor="coupon">Coupon code</label>
        <input
          id="coupon"
          placeholder="Optional, e.g. FURNITURE10"
          value={couponCode}
          onChange={(event) => setCouponCode(event.target.value)}
        />
      </div>

      <h3>Products</h3>
      {products.isPending && <p className="hint">Loading products…</p>}
      <ErrorMessage error={products.error} />
      <ul className="catalog">
        {products.data?.map((product) => {
          const quantity = cart.get(product.id) ?? 0;
          const max = maxQuantity(product);
          const price = currency === "EUR" ? product.eurMinor : product.gbpMinor;
          return (
            <li key={product.id} className={`product ${quantity ? "product-selected" : ""}`}>
              <div className="product-info">
                <strong>{product.name}</strong>
                <span className="muted">{product.shortDescription}</span>
                <span className="product-meta">
                  {product.category && <span className="tag">{product.category}</span>}
                  {product.inStock > 0
                    ? `${product.inStock} in stock`
                    : product.allowSellingWhenOutOfStock
                      ? "Backorder available"
                      : "Out of stock"}
                </span>
              </div>
              <div className="product-buy">
                <span className="price">
                  {price == null ? "—" : formatMoney(price, currency ?? "GBP")}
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
                    onChange={(event) => setQuantity(product, Number(event.target.value))}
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
          );
        })}
      </ul>

      <div className="preview" aria-live="polite">
        <h3>
          Order preview {preview.isFetching && <span className="muted">· updating…</span>}
        </h3>
        {!customer.data && <p className="hint">Enter a known customer email to see prices and totals.</p>}
        {customer.data && !cart.size && <p className="hint">Add at least one product.</p>}
        {orderRequest && preview.isError && <ErrorMessage error={preview.error} />}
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
        {createOrder.isPending ? "Creating order…" : "Create order"}
      </button>
    </section>
  );
}
