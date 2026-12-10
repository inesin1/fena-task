import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { createApp } from './app.js'

const findProducts = vi.fn()

function mockDatabase() {
  findProducts.mockResolvedValue([
    { id: 'product-chair', name: 'Oak Dining Chair' },
  ])
  return { product: { findMany: findProducts } } as unknown as PrismaClient
}

describe('backend API', () => {
  const servers: Array<{ close: (callback: () => void) => void }> = []

  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve) => server.close(() => resolve())),
        ),
    )
  })

  async function startApi(database: PrismaClient) {
    const server = createApp(database).listen(0, '127.0.0.1')
    servers.push(server)
    await once(server, 'listening')
    const address = server.address() as AddressInfo
    return `http://127.0.0.1:${address.port}`
  }

  it('should return health status', async () => {
    const baseUrl = await startApi(mockDatabase())

    const response = await fetch(`${baseUrl}/health`)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      status: 'ok',
      service: 'api',
    })
  })

  it('should return products', async () => {
    const baseUrl = await startApi(mockDatabase())

    const response = await fetch(`${baseUrl}/products`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([
      { id: 'product-chair', name: 'Oak Dining Chair' },
    ])
  })

  it('should reject invalid customer email', async () => {
    const baseUrl = await startApi(mockDatabase())

    const response = await fetch(`${baseUrl}/customers?email=invalid`)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    })
  })

  it('should reject a coupon check without a code', async () => {
    const baseUrl = await startApi(mockDatabase())

    const response = await fetch(`${baseUrl}/coupons/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', code: ' ' }),
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    })
  })

  it.each(['/orders', '/orders/preview'])(
    'should reject invalid order schema at %s',
    async (path) => {
      const baseUrl = await startApi(mockDatabase())

      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com', items: [] }),
      })
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({
        error: { code: 'INVALID_REQUEST' },
      })
    },
  )

  it('should return a JSON error for unknown routes', async () => {
    const baseUrl = await startApi(mockDatabase())
    const response = await fetch(`${baseUrl}/missing`)
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'ROUTE_NOT_FOUND' },
    })
  })

  it('should return a JSON error for malformed JSON', async () => {
    const baseUrl = await startApi(mockDatabase())
    const response = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    })
  })

  it('should reject pagination offsets outside the supported range', async () => {
    const baseUrl = await startApi(mockDatabase())
    const response = await fetch(`${baseUrl}/orders?page=100000000&limit=100`)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST' },
    })
  })

  it('should keep database diagnostics out of the response', async () => {
    const database = mockDatabase()
    findProducts.mockRejectedValueOnce(new Error('internal database details'))
    const baseUrl = await startApi(database)
    const response = await fetch(`${baseUrl}/products`)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' },
    })
  })
})
