import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { ApiHttpError, parseRequest } from "./errors.js";

const customerQuery = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });

export function createCatalogRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/products", async (_request, response) => {
    const products = await prisma.product.findMany({ orderBy: { id: "asc" } });
    response.json(products);
  });

  router.get("/customers", async (request, response) => {
    const { email } = parseRequest(customerQuery, request.query);
    const customer = await prisma.customer.findUnique({ where: { email } });
    if (!customer) {
      throw new ApiHttpError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
    }
    response.json(customer);
  });

  return router;
}
