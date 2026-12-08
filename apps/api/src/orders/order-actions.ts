import type { PaymentSimulation, Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type OrderActionErrorCode =
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_PENDING"
  | "ORDER_EXPIRED"
  | "REFUND_NOT_AVAILABLE"
  | "IDEMPOTENCY_KEY_CONFLICT";

export class OrderActionError extends Error {
  constructor(public readonly code: OrderActionErrorCode, message: string) {
    super(message);
    this.name = "OrderActionError";
  }
}

const paymentOmit = { idempotencyKey: true } as const;

async function lockOrder(tx: Prisma.TransactionClient, id: string) {
  // Payment and refunds take the same lock before reading state.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE
  `;
  if (rows.length === 0) {
    throw new OrderActionError("ORDER_NOT_FOUND", "Order not found");
  }
  return tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
}

export async function payOrder(
  prisma: PrismaClient,
  id: string,
  simulatedResult: PaymentSimulation,
  idempotencyKey?: string,
) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    if (idempotencyKey !== undefined) {
      const payment = await tx.payment.findUnique({
        where: { orderId_idempotencyKey: { orderId: id, idempotencyKey } },
        omit: paymentOmit,
      });
      if (payment) {
        if (payment.simulatedResult !== simulatedResult) {
          throw new OrderActionError(
            "IDEMPOTENCY_KEY_CONFLICT",
            "Payment key was already used with a different result",
          );
        }
        return { payment, order, idempotent: true };
      }
    }

    if (order.paymentStatus === "succeeded") {
      const payment = await tx.payment.findFirstOrThrow({
        where: { orderId: id, status: "succeeded" },
        omit: paymentOmit,
      });
      return { payment, order, idempotent: true };
    }
    if (order.status === "expired") return null;
    if (order.status !== "pending" || order.paymentStatus !== "pending") {
      throw new OrderActionError("ORDER_NOT_PENDING", "Order is not pending");
    }

    const now = new Date();
    if (order.expiresAt <= now) {
      await tx.payment.updateMany({
        where: { orderId: id, status: "pending" },
        data: { status: "expired", completedAt: now },
      });
      await tx.order.update({
        where: { id },
        data: { status: "expired", paymentStatus: "expired" },
      });
      return null;
    }

    const previous = await tx.payment.findFirst({
      where: { orderId: id },
      orderBy: { attemptNumber: "desc" },
      select: { id: true, status: true, attemptNumber: true },
    });
    const status = simulatedResult === "success" ? "succeeded" : "failed";
    const data = { status, simulatedResult, completedAt: now, idempotencyKey } as const;
    const payment = previous?.status === "pending"
      ? await tx.payment.update({ where: { id: previous.id }, data, omit: paymentOmit })
      : await tx.payment.create({
          data: { ...data, orderId: id, attemptNumber: (previous?.attemptNumber ?? 0) + 1 },
          omit: paymentOmit,
        });
    if (status === "failed") return { payment, order, idempotent: false };

    const paidOrder = await tx.order.update({
      where: { id },
      data: { status: "paid", paymentStatus: "succeeded", paidAt: now },
      include: { items: true },
    });
    await tx.notification.create({ data: { orderId: id } });
    return { payment, order: paidOrder, idempotent: false };
  });

  // Report expiration after committing the state change.
  if (!result) throw new OrderActionError("ORDER_EXPIRED", "Order has expired");
  return result;
}

export async function refundOrder(prisma: PrismaClient, id: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    const existing = await tx.refund.findUnique({ where: { orderId: id } });
    if (existing) return { refund: existing, order, idempotent: true };
    if (order.status !== "paid") {
      throw new OrderActionError("REFUND_NOT_AVAILABLE", "Only paid orders can be refunded");
    }

    const now = new Date();
    const refund = await tx.refund.create({
      data: { orderId: id, status: "succeeded", completedAt: now },
    });
    const refundedOrder = await tx.order.update({
      where: { id },
      data: { status: "refunded", refundedAt: now },
      include: { items: true },
    });
    return { refund, order: refundedOrder, idempotent: false };
  });
}
