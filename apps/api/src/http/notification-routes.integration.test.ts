import { expect, it, vi } from 'vitest'
import { EmailDeliveryError } from '../notifications/confirmation-email.js'
import { processPendingNotifications } from '../notifications/deliver-notifications.js'
import { postgresFixture } from './testing/postgres-fixture.js'

postgresFixture(
  'confirmation notifications with PostgreSQL',
  ({ getPrisma, post, createOrder, customerEmail, productId }) => {
    const cutoff = new Date('2001-01-01T00:00:00.000Z')

    async function enqueue() {
      const orderId = await createOrder()
      expect(
        (
          await post(`/orders/${orderId}/payments`, {
            simulatedResult: 'success',
          })
        ).status,
      ).toBe(201)
      return getPrisma().notification.update({
        where: { orderId },
        data: { availableAt: cutoff },
      })
    }

    it.each(['success', 'permanent'] as const)(
      'should retry temporary failure and records %s',
      async (result) => {
        const prisma = getPrisma()
        const { id, orderId } = await enqueue()
        const temporary = {
          send: vi
            .fn()
            .mockRejectedValue(
              new EmailDeliveryError('Temporary failure', true),
            ),
        }
        await processPendingNotifications(prisma, temporary, () => cutoff)
        await expect(
          prisma.notification.findUniqueOrThrow({ where: { id } }),
        ).resolves.toMatchObject({
          status: 'pending',
          attemptCount: 1,
          availableAt: new Date(cutoff.getTime() + 30_000),
        })

        const retry = {
          send: vi.fn().mockImplementation(async () => {
            if (result === 'permanent')
              throw new EmailDeliveryError('Permanent failure', false)
          }),
        }
        await processPendingNotifications(
          prisma,
          retry,
          () => new Date(cutoff.getTime() + 29_999),
        )
        expect(retry.send).not.toHaveBeenCalled()
        await processPendingNotifications(
          prisma,
          retry,
          () => new Date(cutoff.getTime() + 30_000),
        )
        expect(retry.send).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ id: orderId }),
          id,
        )
        await expect(
          prisma.notification.findUniqueOrThrow({ where: { id } }),
        ).resolves.toMatchObject({
          status: result === 'success' ? 'succeeded' : 'failed',
          attemptCount: 2,
        })
        await expect(
          prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
        ).resolves.toMatchObject({
          status: 'paid',
          paymentStatus: 'succeeded',
        })
      },
    )

    it('should deliver the saved confirmation after a refund and product edit', async () => {
      const prisma = getPrisma()
      const { id, orderId } = await enqueue()
      expect((await post(`/orders/${orderId}/refunds`)).status).toBe(201)
      await prisma.product.update({
        where: { id: productId },
        data: { name: 'Renamed', gbpMinor: 900 },
      })

      const send = vi.fn().mockResolvedValue(undefined)
      await processPendingNotifications(prisma, { send }, () => cutoff)

      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          id: orderId,
          customerEmail,
          totalMinor: 600,
          items: [
            expect.objectContaining({
              productName: 'Test product',
              unitPriceMinor: 500,
            }),
          ],
        }),
        id,
      )
    })

    it('should respect the claim lease and rejects a stale worker result after recovery', async () => {
      const prisma = getPrisma()
      const { id } = await enqueue()
      let firstStarted!: () => void
      let releaseFirst!: () => void
      const started = new Promise<void>((resolve) => {
        firstStarted = resolve
      })
      const blocked = new Promise<void>((resolve) => {
        releaseFirst = resolve
      })
      const first = processPendingNotifications(
        prisma,
        {
          send: async () => {
            firstStarted()
            await blocked
            throw new EmailDeliveryError('Stale failure', false)
          },
        },
        () => cutoff,
      )
      try {
        await Promise.race([
          started,
          first.then(() => {
            throw new Error('The first worker did not claim the notification')
          }),
        ])
        const send = vi.fn().mockResolvedValue(undefined)
        await processPendingNotifications(
          prisma,
          { send },
          () => new Date(cutoff.getTime() + 59_999),
        )
        expect(send).not.toHaveBeenCalled()

        await processPendingNotifications(
          prisma,
          { send },
          () => new Date(cutoff.getTime() + 60_000),
        )
        expect(send).toHaveBeenCalledExactlyOnceWith(expect.anything(), id)
      } finally {
        releaseFirst()
        await first
      }

      await expect(
        prisma.notification.findUniqueOrThrow({ where: { id } }),
      ).resolves.toMatchObject({
        status: 'succeeded',
        attemptCount: 2,
        lastError: null,
      })
    })

    it.each(['pending', 'processing'] as const)(
      'should cap deliveries after a %s final attempt',
      async (status) => {
        const prisma = getPrisma()
        const { id } = await enqueue()
        await prisma.notification.update({
          where: { id },
          data: { status, attemptCount: status === 'pending' ? 4 : 5 },
        })
        const send = vi
          .fn()
          .mockRejectedValue(new EmailDeliveryError('Temporary failure', true))
        await processPendingNotifications(prisma, { send }, () => cutoff)

        expect(send).toHaveBeenCalledTimes(status === 'pending' ? 1 : 0)
        await expect(
          prisma.notification.findUniqueOrThrow({ where: { id } }),
        ).resolves.toMatchObject({
          status: 'failed',
          attemptCount: 5,
        })
      },
    )
  },
)
