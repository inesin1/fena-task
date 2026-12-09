import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../../generated/prisma/client.js";
import { expireOverdueOrders } from "../orders/index.js";
import { createApp } from "./app.js";

const databaseUrl = process.env.FENA_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("order routes with PostgreSQL", () => {
  const customerId = randomUUID();
  const productId = randomUUID();
  const email = `${customerId}@example.test`;
  let prisma: PrismaClient;
  let server: Server | undefined;
  let baseUrl: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    await prisma.customer.create({
      data: { id: customerId, name: "Test customer", email, deliveryCountry: "GB", orderCurrency: "GBP" },
    });
    await prisma.product.create({
      data: { id: productId, name: "Test product", shortDescription: "Test item", inStock: 10, gbpMinor: 500 },
    });
    server = createApp(prisma).listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    if (!prisma) return;
    try {
      await prisma.$transaction([
        prisma.refund.deleteMany({ where: { order: { customerId } } }),
        prisma.order.deleteMany({ where: { customerId } }),
        prisma.customer.deleteMany({ where: { id: customerId } }),
        prisma.product.deleteMany({ where: { id: productId } }),
      ]);
    } finally {
      await prisma.$disconnect();
    }
  });

  function post(path: string, body?: object, key?: string) {
    const headers = new Headers({ "content-type": "application/json" });
    if (key) headers.set("idempotency-key", key);
    return fetch(`${baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  }

  async function createOrder() {
    const response = await post("/orders", { email, items: [{ productId, quantity: 1 }] });
    expect(response.status).toBe(201);
    return (await response.json() as { id: string }).id;
  }

  it("replays a failed payment with the same key and rejects reuse for a different result", async () => {
    const orderId = await createOrder();
    const path = `/orders/${orderId}/payments`;
    const first = await post(path, { simulatedResult: "failure" }, "failed-attempt");
    const replay = await post(path, { simulatedResult: "failure" }, "failed-attempt");
    const conflicting = await post(path, { simulatedResult: "success" }, "failed-attempt");

    expect([first.status, replay.status, conflicting.status]).toEqual([201, 200, 409]);
    const result = await first.json();
    expect(result).toMatchObject({ payment: { status: "failed" }, order: { paymentStatus: "pending" } });
    expect(result.payment).not.toHaveProperty("idempotencyKey");
    expect(await replay.json()).toEqual(result);
    expect(await conflicting.json()).toMatchObject({ error: { code: "IDEMPOTENCY_KEY_CONFLICT" } });
    await expect(prisma.payment.count({ where: { orderId } })).resolves.toBe(1);
  });

  it("commits expiration before returning conflict, including after a failed attempt", async () => {
    for (const failFirst of [false, true]) {
      const orderId = await createOrder();
      const path = `/orders/${orderId}/payments`;
      if (failFirst) expect((await post(path, { simulatedResult: "failure" })).status).toBe(201);
      await prisma.order.update({ where: { id: orderId }, data: { expiresAt: new Date(0) } });

      const expired = await post(path, { simulatedResult: "success" });
      expect(expired.status).toBe(409);
      expect(await expired.json()).toMatchObject({ error: { code: "ORDER_EXPIRED" } });
      const details = await fetch(`${baseUrl}/orders/${orderId}`);
      expect(await details.json()).toMatchObject({
        status: "expired",
        paymentStatus: "expired",
        payments: [{ status: failFirst ? "failed" : "expired" }],
      });
    }
  });

  it("commits one successful payment, notification and refund under concurrent requests", async () => {
    const orderId = await createOrder();
    const pay = () => post(`/orders/${orderId}/payments`, { simulatedResult: "success" });
    const paymentResponses = await Promise.all([pay(), pay(), pay()]);
    expect(paymentResponses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    await expect(prisma.payment.count({ where: { orderId, status: "succeeded" } })).resolves.toBe(1);
    await expect(prisma.notification.count({ where: { orderId } })).resolves.toBe(1);

    const refund = () => post(`/orders/${orderId}/refunds`);
    const refundResponses = await Promise.all([refund(), refund(), refund()]);
    expect(refundResponses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    await expect(prisma.refund.count({ where: { orderId } })).resolves.toBe(1);

    const list = await fetch(`${baseUrl}/orders?customerEmail=${email}&status=refunded&limit=1`);
    expect(await list.json()).toMatchObject({ total: 1, pages: 1, orders: [{ id: orderId }] });
  });

  it("expires at the deadline, preserves failed attempts and leaves paid orders unchanged", async () => {
    const deadline = new Date("2000-01-01T00:00:00.000Z");
    const pendingOrderId = await createOrder();
    const failedOrderId = await createOrder();
    const paidOrderId = await createOrder();
    const orders = [pendingOrderId, failedOrderId, paidOrderId];

    expect((await post(`/orders/${failedOrderId}/payments`, { simulatedResult: "failure" })).status).toBe(201);
    expect((await post(`/orders/${paidOrderId}/payments`, { simulatedResult: "success" })).status).toBe(201);
    await prisma.order.updateMany({
      where: { id: { in: orders } },
      data: { expiresAt: deadline },
    });

    await expect(expireOverdueOrders(prisma, new Date(deadline.getTime() - 1))).resolves.toEqual({
      expiredCount: 0,
    });
    const results = await Promise.all([
      expireOverdueOrders(prisma, deadline),
      expireOverdueOrders(prisma, deadline),
    ]);
    expect(results.reduce((count, result) => count + result.expiredCount, 0)).toBe(2);

    await expect(prisma.order.findUniqueOrThrow({ where: { id: pendingOrderId } })).resolves.toMatchObject({
      status: "expired",
      paymentStatus: "expired",
    });
    await expect(prisma.payment.findMany({ where: { orderId: pendingOrderId } })).resolves.toMatchObject([
      { status: "expired" },
    ]);
    await expect(prisma.order.findUniqueOrThrow({ where: { id: failedOrderId } })).resolves.toMatchObject({
      status: "expired",
      paymentStatus: "expired",
    });
    await expect(prisma.payment.findMany({ where: { orderId: failedOrderId } })).resolves.toMatchObject([
      { status: "failed" },
    ]);
    await expect(prisma.order.findUniqueOrThrow({ where: { id: paidOrderId } })).resolves.toMatchObject({
      status: "paid",
      paymentStatus: "succeeded",
      expiresAt: deadline,
    });
    await expect(expireOverdueOrders(prisma, deadline)).resolves.toEqual({ expiredCount: 0 });
  });
});
