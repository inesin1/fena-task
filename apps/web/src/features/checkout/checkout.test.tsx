import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { buildOrder, buildProduct, customer } from '../../test/factories'
import {
  type Handler,
  mockApi,
  renderWithQueryClient,
  requestBodies,
} from '../../test/mock-api'
import { Checkout } from './Checkout'
import { ProductCatalog } from './ProductCatalog'

const furnitureCoupon = {
  code: 'FURNITURE10',
  discountPercentage: 10,
  category: 'furniture',
}
const orderWithoutCoupon = buildOrder({
  couponCode: null,
  couponPercentage: null,
  discountMinor: 0,
  vatMinor: 5200,
  totalMinor: 31198,
})

function mockCheckoutApi({
  coupon,
  preview,
}: {
  coupon: Handler
  preview: Handler
}) {
  return mockApi(
    new Map<string, Handler>([
      ['GET /products', () => ({ body: [buildProduct()] })],
      ['POST /coupons/validate', coupon],
      ['POST /orders/preview', preview],
      ['POST /orders', () => ({ status: 201, body: buildOrder() })],
    ]),
  )
}

function renderCheckout() {
  const onOrderCreated = vi.fn()
  const user = userEvent.setup()
  renderWithQueryClient(
    <Checkout customer={customer} onOrderCreated={onOrderCreated} />,
  )
  return { user, onOrderCreated }
}

async function applyCoupon(
  user: ReturnType<typeof userEvent.setup>,
  code: string,
) {
  await user.type(screen.getByLabelText('Coupon code'), code)
  await user.click(screen.getByRole('button', { name: 'Apply' }))
}

async function addChairs(user: ReturnType<typeof userEvent.setup>) {
  const increase = await screen.findByRole('button', {
    name: 'Increase Oak Dining Chair',
  })
  await user.click(increase)
  await user.click(increase)
}

describe('checkout', () => {
  it('should not sell a product without a price in the customer currency', () => {
    render(
      <ProductCatalog
        products={[buildProduct({ gbpMinor: null })]}
        currency="GBP"
        cart={new Map()}
        onQuantityChange={vi.fn()}
      />,
    )

    expect(screen.getByText('Not sold in your currency')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Increase Oak Dining Chair' }),
    ).toBeDisabled()
    expect(screen.getByLabelText('Oak Dining Chair quantity')).toBeDisabled()
  })

  it('should apply a validated coupon and create the previewed order', async () => {
    const fetchMock = mockCheckoutApi({
      coupon: () => ({ body: furnitureCoupon }),
      preview: () => ({ body: buildOrder() }),
    })
    const { user, onOrderCreated } = renderCheckout()

    await applyCoupon(user, 'FURNITURE10')
    expect(
      await screen.findByText(/10% off furniture items/),
    ).toBeInTheDocument()
    await addChairs(user)
    const total = await screen.findByText('£280.78', {}, { timeout: 2000 })
    const preview = within(total.closest('dl') as HTMLElement)
    expect(preview.getByText('£259.98')).toBeInTheDocument()
    expect(preview.getByText('−£26.00')).toBeInTheDocument()
    expect(preview.getByText('£46.80')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create order' }))

    await vi.waitFor(() =>
      expect(onOrderCreated).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1' }),
      ),
    )
    expect(requestBodies(fetchMock, '/coupons/validate')).toEqual([
      { email: customer.email, code: 'FURNITURE10' },
    ])
    expect(requestBodies(fetchMock, '/orders')).toEqual([
      {
        email: customer.email,
        items: [{ productId: 'product-chair', quantity: 2 }],
        couponCode: 'FURNITURE10',
      },
    ])
  })

  it('should reject an invalid coupon without blocking the order', async () => {
    const fetchMock = mockCheckoutApi({
      coupon: () => ({
        status: 409,
        body: {
          error: {
            code: 'INVALID_COUPON',
            message: 'Invalid coupon: EXPIRED5',
          },
        },
      }),
      preview: () => ({ body: orderWithoutCoupon }),
    })
    const { user } = renderCheckout()

    await applyCoupon(user, 'EXPIRED5')
    await addChairs(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid coupon: EXPIRED5',
    )
    expect(
      await screen.findByText('£311.98', {}, { timeout: 2000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create order' })).toBeEnabled()
    expect(
      requestBodies(fetchMock, '/orders/preview').at(-1),
    ).not.toHaveProperty('couponCode')
  })

  it('should hold a category coupon until the cart has a matching item', async () => {
    const fetchMock = mockCheckoutApi({
      coupon: () => ({
        body: { ...furnitureCoupon, code: 'TECH20', category: 'electronics' },
      }),
      preview: () => ({ body: orderWithoutCoupon }),
    })
    const { user } = renderCheckout()

    await applyCoupon(user, 'TECH20')
    await addChairs(user)

    expect(
      await screen.findByText(
        'Applies only to electronics items. Add one to use it.',
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByText('£311.98', {}, { timeout: 2000 }),
    ).toBeInTheDocument()
    expect(
      requestBodies(fetchMock, '/orders/preview').at(-1),
    ).not.toHaveProperty('couponCode')

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByLabelText('Coupon code')).toHaveValue('')
  })
})
