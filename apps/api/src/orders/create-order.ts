import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { allocateWholeAmount, calculateOrderTotals } from "./calculations.js";
import type { CreateOrderInput, OrderItemInput } from "./types.js";
import { OrderCreationError } from "./types.js";

const MAX_ORDER_ITEM_QUANTITY = 2_147_483_647;
const MAX_MINOR_AMOUNT = 2_147_483_647;

function mergeOrderItemInputs(items: OrderItemInput[]): OrderItemInput[] {
  if (items.length === 0) {
    throw new OrderCreationError("EMPTY_ORDER", "Order must contain at least one item");
  }

  const quantities = new Map<string, number>();
  for (const { productId, quantity } of items) {
    const totalQuantity = (quantities.get(productId) ?? 0) + quantity;
    if (!Number.isInteger(quantity) || quantity <= 0 || totalQuantity > MAX_ORDER_ITEM_QUANTITY) {
      throw new OrderCreationError(
        "INVALID_QUANTITY",
        `Invalid order quantity for product ${productId}`,
      );
    }
    quantities.set(productId, totalQuantity);
  }
  return Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
}

async function prepareOrder(
  tx: Prisma.TransactionClient,
  input: CreateOrderInput,
  items: OrderItemInput[],
) {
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

  const { deliveryCountry: country, orderCurrency: currency } = customer;
  const products = await tx.product.findMany({
    where: { id: { in: items.map((item) => item.productId) } },
  });
  const productsById = new Map(products.map((product) => [product.id, product]));
  const preparedItems: Array<{
    product: (typeof products)[number];
    quantity: number;
    unitPriceMinor: number;
    subtotalMinor: number;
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
    if (unitPriceMinor === null || unitPriceMinor < 0) {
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
    const subtotalMinor = unitPriceMinor * item.quantity;
    if (subtotalMinor > MAX_MINOR_AMOUNT) {
      throw new OrderCreationError(
        "ORDER_AMOUNT_TOO_LARGE",
        `Order amount is too large for product ${item.productId}`,
      );
    }
    preparedItems.push({
      product,
      quantity: item.quantity,
      unitPriceMinor,
      subtotalMinor,
    });
  }

  let coupon = null;
  const couponCode = input.couponCode?.trim();
  if (couponCode) {
    coupon = await tx.discountCoupon.findUnique({
      where: {
        customerId_code: {
          customerId: customer.id,
          code: couponCode,
        },
      },
    });
    const couponCategory = coupon?.category ?? null;
    if (
      !coupon ||
      coupon.expired ||
      (couponCategory !== null &&
        !preparedItems.some(
          ({ product }) => product.category === couponCategory,
        ))
    ) {
      throw new OrderCreationError(
        "INVALID_COUPON",
        `Invalid coupon: ${couponCode}`,
      );
    }
  }

  const couponCategory = coupon?.category ?? null;
  const discountWeights = preparedItems.map(({ product, subtotalMinor }) =>
    couponCategory === null || product.category === couponCategory ? subtotalMinor : 0,
  );
  const subtotalMinor = preparedItems.reduce((sum, item) => {
    const total = sum + item.subtotalMinor;
    if (total > MAX_MINOR_AMOUNT) {
      throw new OrderCreationError(
        "ORDER_AMOUNT_TOO_LARGE",
        "Order total amount is too large",
      );
    }
    return total;
  }, 0);
  const totals = calculateOrderTotals(
    subtotalMinor,
    country,
    coupon?.discountPercentage ?? 0,
    discountWeights.reduce((sum, weight) => sum + weight, 0),
  );
  if (totals.totalMinor > MAX_MINOR_AMOUNT) {
    throw new OrderCreationError(
      "ORDER_AMOUNT_TOO_LARGE",
      "Order total amount is too large",
    );
  }
  const lineDiscounts = allocateWholeAmount(discountWeights, totals.discountMinor);
  const lineNets = preparedItems.map(
    ({ subtotalMinor }, index) => subtotalMinor - lineDiscounts[index]!,
  );
  const lineVats = allocateWholeAmount(lineNets, totals.vatMinor);

  return {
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
    items: preparedItems.map(({ product, quantity, unitPriceMinor, subtotalMinor }, index) => ({
      productId: product.id,
      productName: product.name,
      category: product.category,
      quantity,
      unitPriceMinor,
      lineSubtotalMinor: subtotalMinor,
      lineDiscountMinor: lineDiscounts[index]!,
      lineVatMinor: lineVats[index]!,
      lineTotalMinor: lineNets[index]! + lineVats[index]!,
    })),
  };
}

export async function previewOrder(prisma: PrismaClient, input: CreateOrderInput) {
  const items = mergeOrderItemInputs(input.items);
  const { customerId: _customerId, ...preview } = await prepareOrder(prisma, input, items);
  return preview;
}

export async function createOrder(
  prisma: PrismaClient,
  input: CreateOrderInput,
  now = new Date(),
) {
  const items = mergeOrderItemInputs(input.items);

  return prisma.$transaction(async (tx) => {
    const { items: orderItems, ...snapshot } = await prepareOrder(tx, input, items);
    const order = await tx.order.create({
      data: {
        ...snapshot,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        items: { create: orderItems },
      },
      include: { items: true },
    });

    // Lock products in the same order across transactions.
    const stockItems = [...items].sort((left, right) =>
      left.productId < right.productId ? -1 : Number(left.productId > right.productId),
    );
    for (const { productId, quantity } of stockItems) {
      const updated = await tx.$executeRaw`
        UPDATE "Product"
        SET "inStock" = GREATEST("inStock" - ${quantity}::integer, 0),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${productId}
          AND ("allowSellingWhenOutOfStock" OR "inStock" >= ${quantity}::integer)
      `;
      if (updated !== 1) {
        throw new OrderCreationError(
          "INSUFFICIENT_STOCK",
          `Insufficient stock for product ${productId}`,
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
