import type { OrderCurrency, Product } from '@fena/shared'
import { formatMoney } from '../../lib/format'

interface ProductCatalogProps {
  products: Product[]
  currency: OrderCurrency
  cart: Map<string, number>
  onQuantityChange: (productId: string, quantity: number) => void
}

const MAX_BACKORDER_QUANTITY = 999

function maxQuantity(product: Product, price: number | null): number {
  if (price == null) return 0
  return product.allowSellingWhenOutOfStock
    ? MAX_BACKORDER_QUANTITY
    : product.inStock
}

function stockLabel(product: Product, price: number | null): string {
  if (price == null) return 'Not sold in your currency'
  if (product.inStock > 0) return `${product.inStock} in stock`
  return product.allowSellingWhenOutOfStock
    ? 'Backorder available'
    : 'Out of stock'
}

export function ProductCatalog({
  products,
  currency,
  cart,
  onQuantityChange,
}: ProductCatalogProps) {
  return (
    <ul className="catalog">
      {products.map((product) => {
        const quantity = cart.get(product.id) ?? 0
        const price = currency === 'EUR' ? product.eurMinor : product.gbpMinor
        const max = maxQuantity(product, price)
        const setQuantity = (value: number) =>
          onQuantityChange(
            product.id,
            Math.min(Math.max(Math.trunc(value) || 0, 0), max),
          )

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
                {stockLabel(product, price)}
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
                  onClick={() => setQuantity(quantity - 1)}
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
                  onChange={(event) => setQuantity(Number(event.target.value))}
                />
                <button
                  type="button"
                  aria-label={`Increase ${product.name}`}
                  disabled={quantity >= max}
                  onClick={() => setQuantity(quantity + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
