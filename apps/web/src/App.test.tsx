import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import { buildProduct, customer, emptyOrderList } from './test/factories'
import { type Handler, mockApi, renderWithQueryClient } from './test/mock-api'

async function signIn(email: string) {
  const user = userEvent.setup()
  renderWithQueryClient(<App />)
  await user.type(screen.getByLabelText('Customer email'), email)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  return user
}

describe('app', () => {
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

    await signIn('nobody@example.com')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Customer not found',
    )
    expect(
      screen.queryByRole('heading', { name: 'New order' }),
    ).not.toBeInTheDocument()
  })

  it('should open checkout and order history for a known customer until logout', async () => {
    mockApi(
      new Map<string, Handler>([
        ['GET /customers', () => ({ body: customer })],
        ['GET /products', () => ({ body: [buildProduct()] })],
        ['GET /orders', () => ({ body: emptyOrderList })],
      ]),
    )

    const user = await signIn(customer.email)

    expect(await screen.findByText('Alice Morgan')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'New order' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Order history' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Logout' }))

    expect(screen.getByLabelText('Customer email')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'New order' }),
    ).not.toBeInTheDocument()
  })
})
