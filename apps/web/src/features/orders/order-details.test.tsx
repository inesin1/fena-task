import type { OrderDetails } from '@fena/shared'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { buildOrder, emptyOrderList } from '../../test/factories'
import {
  type Handler,
  mockApi,
  renderWithQueryClient,
} from '../../test/mock-api'
import { OrderDetailsDialog } from './OrderDetailsDialog'

describe('order details', () => {
  function renderDetails(order: OrderDetails, extra: [string, Handler][] = []) {
    const fetchMock = mockApi(
      new Map<string, Handler>([
        ['GET /orders/order-1', () => ({ body: order })],
        ['GET /orders', () => ({ body: emptyOrderList })],
        ...extra,
      ]),
    )
    renderWithQueryClient(
      <OrderDetailsDialog orderId="order-1" onClose={() => undefined} />,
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

      const badgeText = `order: ${statuses.status}`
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
