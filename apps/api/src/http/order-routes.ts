import { Router } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '../../generated/prisma/client.js'
import {
  createOrder,
  idempotencyKeyOmit,
  payOrder,
  previewOrder,
  refundOrder,
} from '../orders/index.js'
import { ApiHttpError, parseRequest } from './errors.js'

const email = z.string().trim().toLowerCase().pipe(z.email())

const createOrderBody = z.object({
  email,
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
  couponCode: z.string().trim().min(1).optional(),
  deliveryCountry: z.enum(['GB', 'IE']).optional(),
  currency: z.enum(['GBP', 'EUR']).optional(),
})

const orderListQuery = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    customerEmail: email.optional(),
    status: z.enum(['pending', 'paid', 'expired', 'refunded']).optional(),
    paymentStatus: z.enum(['pending', 'succeeded', 'expired']).optional(),
  })
  .refine(({ page, limit }) => (page - 1) * limit <= 2_147_483_647, {
    path: ['page'],
    message: 'Page offset is too large',
  })

const paymentBody = z.object({
  simulatedResult: z.enum(['success', 'failure']),
})
const idempotencyKey = z
  .string()
  .regex(/^[A-Za-z0-9._:-]{1,128}$/)
  .optional()
const refundBody = z.object({}).strict()

export function createOrdersRouter(prisma: PrismaClient) {
  const router = Router()

  router.post('/preview', async (request, response) => {
    response.json(
      await previewOrder(prisma, parseRequest(createOrderBody, request.body)),
    )
  })

  router.post('/', async (request, response) => {
    const { order, idempotent } = await createOrder(prisma, {
      ...parseRequest(createOrderBody, request.body),
      idempotencyKey: parseRequest(
        idempotencyKey,
        request.headers['idempotency-key'],
      ),
    })
    response.status(idempotent ? 200 : 201).json(order)
  })

  router.get('/', async (request, response) => {
    const { page, limit, customerEmail, status, paymentStatus } = parseRequest(
      orderListQuery,
      request.query,
    )
    const where = { customerEmail, status, paymentStatus }
    const [orders, total] = await prisma.$transaction(
      [
        prisma.order.findMany({
          where,
          include: { items: true },
          omit: idempotencyKeyOmit,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.order.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    )

    response.json({
      items: orders,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    })
  })

  router.get('/:id', async (request, response) => {
    const order = await prisma.order.findUnique({
      where: { id: request.params.id },
      include: {
        items: true,
        payments: {
          orderBy: { attemptNumber: 'asc' },
          omit: idempotencyKeyOmit,
        },
        refunds: true,
      },
      omit: idempotencyKeyOmit,
    })
    if (!order) {
      throw new ApiHttpError(404, 'ORDER_NOT_FOUND', 'Order not found')
    }
    response.json(order)
  })

  router.post('/:id/payments', async (request, response) => {
    const { simulatedResult } = parseRequest(paymentBody, request.body)
    const key = parseRequest(idempotencyKey, request.headers['idempotency-key'])
    const { idempotent, payment, order } = await payOrder(
      prisma,
      request.params.id,
      simulatedResult,
      key,
    )
    response.status(idempotent ? 200 : 201).json({ payment, order })
  })

  router.post('/:id/refunds', async (request, response) => {
    parseRequest(refundBody, request.body ?? {})
    const { idempotent, refund, order } = await refundOrder(
      prisma,
      request.params.id,
    )
    response.status(idempotent ? 200 : 201).json({ refund, order })
  })

  return router
}
