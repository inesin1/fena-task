import type {
  CalculatedOrderTotals,
  DeliveryCountry,
  OrderItemInput,
} from "./types.js";
import { OrderCreationError } from "./types.js";

export function roundPositiveRatio(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || numerator < 0) {
    throw new Error("Numerator must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error("Denominator must be a positive safe integer");
  }
  return Math.floor((numerator + denominator / 2) / denominator);
}

export function getVatRateBasisPoints(country: DeliveryCountry): number {
  if (country === "GB") return 2000;
  if (country === "IE") return 2300;
  throw new Error(`Unsupported delivery country: ${country}`);
}

export function calculateOrderTotals(
  subtotalMinor: number,
  country: DeliveryCountry,
  couponPercentage = 0,
): CalculatedOrderTotals {
  if (!Number.isSafeInteger(subtotalMinor) || subtotalMinor < 0) {
    throw new Error("Subtotal must be a non-negative safe integer");
  }
  if (
    !Number.isSafeInteger(couponPercentage) ||
    couponPercentage < 0 ||
    couponPercentage > 100
  ) {
    throw new Error("Coupon percentage must be an integer between 0 and 100");
  }

  const discountMinor = roundPositiveRatio(
    subtotalMinor * couponPercentage,
    100,
  );
  const netMinor = subtotalMinor - discountMinor;
  const vatMinor = roundPositiveRatio(
    netMinor * getVatRateBasisPoints(country),
    10000,
  );

  return {
    subtotalMinor,
    discountMinor,
    netMinor,
    vatMinor,
    totalMinor: netMinor + vatMinor,
  };
}

export function mergeOrderItemInputs(
  items: OrderItemInput[],
): OrderItemInput[] {
  const quantities = new Map<string, number>();
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new OrderCreationError(
        "INVALID_QUANTITY",
        `Quantity for product ${item.productId} must be a positive integer`,
      );
    }
    quantities.set(
      item.productId,
      (quantities.get(item.productId) ?? 0) + item.quantity,
    );
  }
  return Array.from(quantities, ([productId, quantity]) => ({
    productId,
    quantity,
  }));
}

export function allocateWholeAmount(
  weights: number[],
  amount: number,
): number[] {
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightTotal === 0) return weights.map(() => 0);

  const allocations = weights.map((weight) =>
    Math.floor((weight * amount) / weightTotal),
  );
  let remainder = amount - allocations.reduce((sum, value) => sum + value, 0);

  for (let index = 0; remainder > 0; index = (index + 1) % weights.length) {
    allocations[index]! += 1;
    remainder -= 1;
  }

  return allocations;
}
