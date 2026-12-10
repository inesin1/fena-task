import { describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { createOrder, previewOrder } from './index.js'

const email = 'alice@example.com'
const desk = { productId: 'desk', quantity: 1 }
const camera = { productId: 'camera', quantity: 1 }

function mockDatabase() {
  const tx = {
    customer: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'customer-1',
        email,
        deliveryCountry: 'GB',
        orderCurrency: 'GBP',
      }),
    },
    product: {
      update: vi.fn(),
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'desk',
          name: 'Desk',
          category: 'furniture',
          gbpMinor: 5,
          inStock: 2,
          allowSellingWhenOutOfStock: false,
        },
        {
          id: 'camera',
          name: 'Camera',
          category: 'electronics',
          gbpMinor: 10,
          inStock: 1,
          allowSellingWhenOutOfStock: true,
        },
      ]),
    },
    discountCoupon: {
      findUnique: vi.fn().mockResolvedValue({
        code: 'FURNITURE10',
        expired: false,
        category: 'furniture',
        discountPercentage: 10,
      }),
    },
    order: { create: vi.fn().mockResolvedValue({ id: 'order-1' }) },
    payment: { create: vi.fn() },
    $queryRaw: vi
      .fn<
        (query: TemplateStringsArray, productId: string) => Promise<unknown>
      >()
      .mockResolvedValue([{ inStock: 1, allowSellingWhenOutOfStock: true }]),
  }
  const $transaction = vi.fn((run: (transaction: typeof tx) => unknown) =>
    run(tx),
  )
  const database = { $transaction } as unknown as PrismaClient
  return { database, tx, $transaction }
}

describe('createOrder', () => {
  it('should reject an empty cart before opening a transaction', async () => {
    const { database, $transaction } = mockDatabase()

    await expect(
      createOrder(database, { email, items: [] }),
    ).rejects.toMatchObject({
      code: 'EMPTY_ORDER',
    })
    expect($transaction).not.toHaveBeenCalled()
  })

  it.each([
    { case: 'zero quantity', items: [{ ...desk, quantity: 0 }] },
    {
      case: 'merged quantity exceeds the limit',
      items: [{ ...desk, quantity: 2_147_483_647 }, desk],
    },
  ])('should reject invalid quantities ($case)', async ({ items }) => {
    const { database, $transaction } = mockDatabase()

    await expect(createOrder(database, { email, items })).rejects.toMatchObject(
      {
        code: 'INVALID_QUANTITY',
      },
    )
    expect($transaction).not.toHaveBeenCalled()
  })

  it('should discount matching items and reserve stock in product ID order', async () => {
    const { database, tx } = mockDatabase()
    const createdAt = new Date('2026-12-08T12:00:00Z')

    await createOrder(
      database,
      { email, items: [desk, camera, desk], couponCode: 'FURNITURE10' },
      createdAt,
    )

    expect(tx.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        createdAt,
        expiresAt: new Date('2026-12-08T12:10:00Z'),
        subtotalMinor: 20,
        discountMinor: 1,
        vatMinor: 4,
        vatRateBasisPoints: 2000,
        totalMinor: 23,
        items: {
          create: [
            expect.objectContaining({
              productId: 'desk',
              quantity: 2,
              reservedQuantity: 1,
              lineDiscountMinor: 1,
              lineTotalMinor: 11,
            }),
            expect.objectContaining({
              productId: 'camera',
              quantity: 1,
              reservedQuantity: 1,
              lineDiscountMinor: 0,
              lineTotalMinor: 12,
            }),
          ],
        },
      }),
      include: { items: true },
      omit: { idempotencyKey: true },
    })
    expect(tx.$queryRaw.mock.calls.map(([, productId]) => productId)).toEqual([
      'camera',
      'desk',
    ])
    expect(tx.product.update.mock.calls).toEqual([
      [{ where: { id: 'camera' }, data: { inStock: { decrement: 1 } } }],
      [{ where: { id: 'desk' }, data: { inStock: { decrement: 1 } } }],
    ])
  })

  it('should reject an unknown customer email', async () => {
    const { database, tx } = mockDatabase()
    tx.customer.findUnique.mockResolvedValueOnce(null)

    await expect(
      createOrder(database, { email: 'nobody@example.com', items: [desk] }),
    ).rejects.toMatchObject({
      code: 'UNKNOWN_CUSTOMER',
    })
    expect(tx.order.create).not.toHaveBeenCalled()
  })

  it('should reject a regular item above available stock before writing', async () => {
    const { database, tx } = mockDatabase()

    await expect(
      createOrder(database, { email, items: [{ ...desk, quantity: 3 }] }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' })
    expect(tx.order.create).not.toHaveBeenCalled()
    expect(tx.$queryRaw).not.toHaveBeenCalled()
  })

  it('should reject a coupon that does not belong to the customer', async () => {
    const { database, tx } = mockDatabase()
    tx.discountCoupon.findUnique.mockResolvedValueOnce(null)

    await expect(
      createOrder(database, { email, items: [desk], couponCode: 'ALL15' }),
    ).rejects.toMatchObject({ code: 'INVALID_COUPON' })
    expect(tx.discountCoupon.findUnique).toHaveBeenCalledWith({
      where: { customerId_code: { customerId: 'customer-1', code: 'ALL15' } },
    })
  })

  it('should allocate no discount or VAT to a zero-price item', async () => {
    const { database, tx } = mockDatabase()
    tx.product.findMany.mockResolvedValueOnce([
      {
        id: 'desk',
        name: 'Desk',
        category: 'furniture',
        gbpMinor: 5,
        inStock: 2,
        allowSellingWhenOutOfStock: false,
      },
      {
        id: 'camera',
        name: 'Free sample',
        category: 'furniture',
        gbpMinor: 0,
        inStock: 1,
        allowSellingWhenOutOfStock: false,
      },
    ])

    await createOrder(database, {
      email,
      items: [desk, camera],
      couponCode: 'FURNITURE10',
    })

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: {
            create: [
              expect.objectContaining({
                productId: 'desk',
                lineDiscountMinor: 1,
                lineVatMinor: 1,
                lineTotalMinor: 5,
              }),
              expect.objectContaining({
                productId: 'camera',
                lineDiscountMinor: 0,
                lineVatMinor: 0,
                lineTotalMinor: 0,
              }),
            ],
          },
        }),
      }),
    )
  })

  it('should reject a category coupon when no item matches', async () => {
    const { database, tx } = mockDatabase()

    await expect(
      createOrder(database, {
        email,
        items: [camera],
        couponCode: 'FURNITURE10',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_COUPON' })
    expect(tx.order.create).not.toHaveBeenCalled()
  })

  it('should reject the order when locked stock is no longer available', async () => {
    const { database, tx } = mockDatabase()
    tx.$queryRaw.mockResolvedValueOnce([
      { inStock: 0, allowSellingWhenOutOfStock: false },
    ])

    await expect(
      createOrder(database, { email, items: [desk] }),
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_STOCK',
    })
    expect(tx.order.create).not.toHaveBeenCalled()
  })

  it('should reject a line subtotal that cannot fit in a PostgreSQL integer', async () => {
    const { database } = mockDatabase()

    await expect(
      createOrder(database, {
        email,
        items: [{ productId: 'camera', quantity: 2147483647 }],
      }),
    ).rejects.toMatchObject({ code: 'ORDER_AMOUNT_TOO_LARGE' })
  })
})

describe('previewOrder', () => {
  it('should calculate the order snapshot without writing to the database', async () => {
    const { tx, $transaction } = mockDatabase()
    const database = tx as unknown as PrismaClient

    const preview = await previewOrder(database, {
      email,
      items: [desk, camera, desk],
      couponCode: 'FURNITURE10',
    })

    expect(preview).toMatchObject({
      customerEmail: email,
      currency: 'GBP',
      subtotalMinor: 20,
      discountMinor: 1,
      vatMinor: 4,
      totalMinor: 23,
      couponCode: 'FURNITURE10',
      items: [
        expect.objectContaining({
          productId: 'desk',
          quantity: 2,
          lineTotalMinor: 11,
        }),
        expect.objectContaining({
          productId: 'camera',
          quantity: 1,
          lineTotalMinor: 12,
        }),
      ],
    })
    expect(preview).not.toHaveProperty('customerId')
    expect($transaction).not.toHaveBeenCalled()
    expect(tx.order.create).not.toHaveBeenCalled()
    expect(tx.$queryRaw).not.toHaveBeenCalled()
  })

  it('should reject an expired coupon', async () => {
    const { tx } = mockDatabase()
    tx.discountCoupon.findUnique.mockResolvedValueOnce({
      code: 'EXPIRED5',
      expired: true,
      category: null,
      discountPercentage: 5,
    })

    await expect(
      previewOrder(tx as unknown as PrismaClient, {
        email,
        items: [desk],
        couponCode: 'EXPIRED5',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_COUPON' })
  })
})
