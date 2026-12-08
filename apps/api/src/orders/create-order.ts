import type { PrismaClient } from "../../generated/prisma/client.js";
import type { CreateOrderInput, DeliveryCountry, OrderCurrency } from "./types.js";
import { OrderCreationError } from "./types.js";
import {
  allocateWholeAmount,
  calculateOrderTotals,
  mergeOrderItemInputs,
} from "./calculations.js";

export async function createOrder(
  prisma: PrismaClient,
  input: CreateOrderInput,
  now = new Date(),
) {
  const items = mergeOrderItemInputs(input.items);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({
      where: { email: input.email.trim().toLowerCase() },
    });
    if (!customer) {
      throw new OrderCreationError(
        "UNKNOWN_CUSTOMER",
        `Unknown customer email: ${input.email}`,
      );
    }

    if (input.deliveryCountry && input.deliveryCountry !== customer.deliveryCountry) {
      throw new OrderCreationError(
        "COUNTRY_MISMATCH",
        `Customer is not in ${input.deliveryCountry}`,
      );
    }
    if (input.currency && input.currency !== customer.orderCurrency) {
      throw new OrderCreationError(
        "CURRENCY_MISMATCH",
        `Customer does not use ${input.currency}`,
      );
    }

    const country = customer.deliveryCountry as DeliveryCountry;
    const currency = customer.orderCurrency as OrderCurrency;
    const products = await tx.product.findMany({
      where: { id: { in: items.map((item) => item.productId) } },
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    const preparedItems: Array<{
      product: (typeof products)[number];
      quantity: number;
      unitPriceMinor: number;
    }> = [];

    for (const item of items) {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new OrderCreationError(
          "UNKNOWN_PRODUCT",
          `Unknown product: ${item.productId}`,
        );
      }

      const unitPriceMinor =
        currency === "GBP" ? product.gbpMinor : product.eurMinor;
      if (unitPriceMinor === null) {
        throw new OrderCreationError(
          "PRODUCT_PRICE_MISSING",
          `Product ${item.productId} has no ${currency} price`,
        );
      }
      if (!product.allowSellingWhenOutOfStock && product.inStock < item.quantity) {
        throw new OrderCreationError(
          "INSUFFICIENT_STOCK",
          `Insufficient stock for product ${item.productId}`,
        );
      }
      preparedItems.push({ product, quantity: item.quantity, unitPriceMinor });
    }

    let coupon = null;
    if (input.couponCode?.trim()) {
      coupon = await tx.discountCoupon.findUnique({
        where: {
          customerId_code: {
            customerId: customer.id,
            code: input.couponCode.trim(),
          },
        },
      });
      const couponCategory = coupon?.category ?? null;
      if (
        !coupon ||
        coupon.expired ||
        (couponCategory !== null &&
          !preparedItems.every(
            ({ product }) => product.category === couponCategory,
          ))
      ) {
        throw new OrderCreationError(
          "INVALID_COUPON",
          `Invalid coupon: ${input.couponCode}`,
        );
      }
    }

    const subtotalMinor = preparedItems.reduce(
      (sum, item) => sum + item.unitPriceMinor * item.quantity,
      0,
    );
    const totals = calculateOrderTotals(
      subtotalMinor,
      country,
      coupon?.discountPercentage ?? 0,
    );
    const lineSubtotals = preparedItems.map(
      ({ unitPriceMinor, quantity }) => unitPriceMinor * quantity,
    );
    const lineDiscounts = allocateWholeAmount(lineSubtotals, totals.discountMinor);
    const lineNets = lineSubtotals.map(
      (subtotal, index) => subtotal - lineDiscounts[index]!,
    );
    const lineVats = allocateWholeAmount(lineNets, totals.vatMinor);

    const order = await tx.order.create({
      data: {
        customerId: customer.id,
        customerEmail: customer.email,
        deliveryCountry: country,
        currency,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        vatMinor: totals.vatMinor,
        totalMinor: totals.totalMinor,
        couponCode: coupon?.code ?? null,
        couponPercentage: coupon?.discountPercentage ?? null,
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        items: {
          create: preparedItems.map(
            ({ product, quantity, unitPriceMinor }, index) => ({
              productId: product.id,
              productName: product.name,
              category: product.category,
              quantity,
              unitPriceMinor,
              lineSubtotalMinor: lineSubtotals[index]!,
              lineDiscountMinor: lineDiscounts[index]!,
              lineVatMinor: lineVats[index]!,
              lineTotalMinor:
                lineSubtotals[index]! -
                lineDiscounts[index]! +
                lineVats[index]!,
            }),
          ),
        },
      },
      include: { items: true },
    });

    for (const item of preparedItems) {
      if (item.product.allowSellingWhenOutOfStock) continue;
      const stockUpdate = await tx.product.updateMany({
        where: { id: item.product.id, inStock: { gte: item.quantity } },
        data: { inStock: { decrement: item.quantity } },
      });
      if (stockUpdate.count !== 1) {
        throw new OrderCreationError(
          "INSUFFICIENT_STOCK",
          `Insufficient stock for product ${item.product.id}`,
        );
      }
    }

    await tx.payment.create({
      data: {
        orderId: order.id,
        status: "pending",
        attemptNumber: 1,
      },
    });

    return order;
  });
}
