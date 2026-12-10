import type {
  Customer,
  OrderDetails as OrderDetailsData,
  Product,
} from '@fena/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { OrderDetails } from './OrderDetails'

interface MockResponse {
  status?: number
  body: unknown
}

type Handler = (body: unknown) => MockResponse

function mockApi(handlers: Map<string, Handler>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url)
    const route = `${init?.method ?? 'GET'} ${pathname}`
    const handler = handlers.get(route)
    if (!handler) throw new Error(`Unexpected request: ${route}`)
    const { status = 200, body } = handler(
      init?.body ? JSON.parse(String(init.body)) : undefined,
    )
    return new Response(JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderWithQueryClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const customer: Customer = {
  id: 'customer-gb-1',
  name: 'Alice Morgan',
  email: 'alice@example.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
}

function buildProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'product-chair',
    name: 'Oak Dining Chair',
    shortDescription: 'Solid oak dining chair',
    inStock: 12,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    gbpMinor: 12999,
    eurMinor: 14999,
    ...overrides,
  }
}

function buildOrder(
  overrides: Partial<OrderDetailsData> = {},
): OrderDetailsData {
  return {
    id: 'order-1',
    customerEmail: customer.email,
    deliveryCountry: 'GB',
    currency: 'GBP',
    status: 'pending',
    paymentStatus: 'pending',
    subtotalMinor: 25998,
    discountMinor: 2600,
    vatMinor: 4680,
    totalMinor: 28078,
    couponCode: 'FURNITURE10',
    couponPercentage: 10,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    paidAt: null,
    refundedAt: null,
    createdAt: new Date().toISOString(),
    items: [
      {
        id: 'item-1',
        productId: 'product-chair',
        productName: 'Oak Dining Chair',
        category: 'furniture',
        quantity: 2,
        unitPriceMinor: 12999,
        lineSubtotalMinor: 25998,
        lineDiscountMinor: 2600,
        lineVatMinor: 4680,
        lineTotalMinor: 28078,
      },
    ],
    payments: [],
    refunds: [],
    ...overrides,
  }
}

const emptyOrderList = { items: [], total: 0, page: 1, limit: 10, pages: 0 }

describe('checkout', () => {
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

  function checkoutHandlers({
    coupon,
    preview,
  }: {
    coupon: Handler
    preview: Handler
  }) {
    return new Map<string, Handler>([
      ['GET /products', () => ({ body: [buildProduct()] })],
      ['GET /customers', () => ({ body: customer })],
      ['GET /orders', () => ({ body: emptyOrderList })],
      ['POST /coupons/validate', coupon],
      ['POST /orders/preview', preview],
      ['POST /orders', () => ({ status: 201, body: buildOrder() })],
      ['GET /orders/order-1', () => ({ body: buildOrder() })],
    ])
  }

  function requestBodies(
    fetchMock: ReturnType<typeof mockApi>,
    pathname: string,
  ) {
    return fetchMock.mock.calls
      .filter(
        ([url, init]) =>
          init?.method === 'POST' && new URL(url).pathname === pathname,
      )
      .map(([, init]) => JSON.parse(String(init?.body)))
  }

  async function signIn() {
    const user = userEvent.setup()
    renderWithQueryClient(<App />)
    await user.type(screen.getByLabelText('Customer email'), customer.email)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Alice Morgan')
    return user
  }

  async function addChairs(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      await screen.findByRole('button', { name: 'Increase Oak Dining Chair' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Increase Oak Dining Chair' }),
    )
  }

  it('should apply a validated coupon and create the previewed order', async () => {
    const fetchMock = mockApi(
      checkoutHandlers({
        coupon: () => ({ body: furnitureCoupon }),
        preview: () => ({ body: buildOrder() }),
      }),
    )
    const user = await signIn()

    await user.type(screen.getByLabelText('Coupon code'), 'FURNITURE10')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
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

    expect(
      await screen.findByRole('heading', { name: 'Order details' }),
    ).toBeInTheDocument()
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

  it('should keep the checkout hidden for an unknown customer email', async () => {
    mockApi(
      new Map<string, Handler>([
        [
          'GET /customers',
          () => ({
            status: 404,
            body: {
              error: {
                code: 'UNKNOWN_CUSTOMER',
                message: 'Customer not found',
              },
            },
          }),
        ],
      ]),
    )
    const user = userEvent.setup()
    renderWithQueryClient(<App />)

    await user.type(
      screen.getByLabelText('Customer email'),
      'nobody@example.com',
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Customer not found',
    )
    expect(
      screen.queryByRole('heading', { name: 'New order' }),
    ).not.toBeInTheDocument()
  })

  it('should reject an invalid coupon without blocking the order', async () => {
    const fetchMock = mockApi(
      checkoutHandlers({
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
      }),
    )
    const user = await signIn()

    await user.type(screen.getByLabelText('Coupon code'), 'EXPIRED5')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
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
    const fetchMock = mockApi(
      checkoutHandlers({
        coupon: () => ({
          body: { ...furnitureCoupon, code: 'TECH20', category: 'electronics' },
        }),
        preview: () => ({ body: orderWithoutCoupon }),
      }),
    )
    const user = await signIn()

    await user.type(screen.getByLabelText('Coupon code'), 'TECH20')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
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

describe('order details', () => {
  function renderDetails(
    order: OrderDetailsData,
    extra: [string, Handler][] = [],
  ) {
    const fetchMock = mockApi(
      new Map<string, Handler>([
        ['GET /orders/order-1', () => ({ body: order })],
        ['GET /orders', () => ({ body: emptyOrderList })],
        ...extra,
      ]),
    )
    renderWithQueryClient(
      <OrderDetails orderId="order-1" onClose={() => undefined} />,
    )
    return fetchMock
  }

  it('should offer payment simulation for a pending order', async () => {
    renderDetails(buildOrder())

    expect(
      await screen.findByRole('button', {
        name: 'Simulate successful payment',
      }),
    ).toBeEnabled()
    expect(
      screen.getByRole('button', { name: 'Simulate failed payment' }),
    ).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: 'Refund in full' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Expires in')).toBeInTheDocument()
  })

  it('should keep the order pending and explain a failed payment', async () => {
    const order = buildOrder()
    const payment = {
      id: 'payment-1',
      status: 'failed',
      attemptNumber: 1,
      simulatedResult: 'failure',
      completedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    }
    const fetchMock = renderDetails(order, [
      [
        'POST /orders/order-1/payments',
        () => ({ status: 201, body: { payment, order } }),
      ],
    ])
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: 'Simulate failed payment' }),
    )

    expect(
      await screen.findByText(/Payment attempt 1 failed/),
    ).toBeInTheDocument()
    const [, init] =
      fetchMock.mock.calls.find(([url]) => url.endsWith('/payments')) ?? []
    expect(new Headers(init?.headers).get('idempotency-key')).toMatch(
      /^[0-9a-f-]{36}$/,
    )
  })

  it('should offer only a refund for a paid order', async () => {
    renderDetails(
      buildOrder({
        status: 'paid',
        paymentStatus: 'succeeded',
        paidAt: new Date().toISOString(),
      }),
    )

    expect(
      await screen.findByRole('button', { name: 'Refund in full' }),
    ).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: /Simulate/ }),
    ).not.toBeInTheDocument()
  })

  it.each([
    { status: 'expired', paymentStatus: 'expired' },
    { status: 'refunded', paymentStatus: 'succeeded' },
  ] as const)(
    'should offer no actions for a $status order',
    async (statuses) => {
      renderDetails(buildOrder(statuses))

      const badgeText = `order${statuses.status}`
      expect(
        await screen.findByText(
          (_, element) =>
            element?.classList.contains('badge') === true &&
            element.textContent === badgeText,
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Simulate|Refund/ }),
      ).not.toBeInTheDocument()
    },
  )
})
