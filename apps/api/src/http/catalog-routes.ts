import { Router } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { validateCoupon } from '../orders/index.js'
import { ApiHttpError, parseRequest } from './errors.js'

const email = z.string().trim().toLowerCase().pipe(z.email())
const customerQuery = z.object({ email })
const couponBody = z.object({ email, code: z.string().trim().min(1) })

export function createCatalogRouter(prisma: PrismaClient) {
  const router = Router()

  router.get('/products', async (_request, response) => {
    const products = await prisma.product.findMany({ orderBy: { id: 'asc' } })
    response.json(products)
  })

  router.get('/customers', async (request, response) => {
    const { email } = parseRequest(customerQuery, request.query)
    const customer = await prisma.customer.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        deliveryCountry: true,
        orderCurrency: true,
      },
    })
    if (!customer) {
      throw new ApiHttpError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found')
    }
    response.json(customer)
  })

  router.post('/coupons/validate', async (request, response) => {
    response.json(
      await validateCoupon(prisma, parseRequest(couponBody, request.body)),
    )
  })

  return router
}
