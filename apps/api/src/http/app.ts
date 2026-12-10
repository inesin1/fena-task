import cors from "cors";
import express from "express";
import type { HealthResponse } from "@fena/shared";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { createCatalogRouter } from "./catalog-routes.js";
import { ApiHttpError, handleError } from "./errors.js";
import { createOrdersRouter } from "./order-routes.js";

export function createApp(prisma: PrismaClient) {
  const app = express();

  app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" }));
  app.use(express.json());

  app.get("/health", (_request, response) => {
    const body: HealthResponse = {
      status: "ok",
      service: "api",
      timestamp: new Date().toISOString(),
    };
    response.json(body);
  });

  app.use(createCatalogRouter(prisma));
  app.use("/orders", createOrdersRouter(prisma));
  app.use(() => {
    throw new ApiHttpError(404, "ROUTE_NOT_FOUND", "Route not found");
  });
  app.use(handleError);

  return app;
}
