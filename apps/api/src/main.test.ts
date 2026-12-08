import { describe, expect, it } from "vitest";
import {
  calculateOrderTotals,
  mergeOrderItemInputs,
  roundPositiveRatio,
} from "./orders/index.js";

describe("order calculation", () => {
  it("rounds discount and VAT using integer half-up arithmetic", () => {
    expect(roundPositiveRatio(1, 2)).toBe(1);
    expect(roundPositiveRatio(1, 3)).toBe(0);
  });

  it("calculates GB VAT for GBP values", () => {
    expect(calculateOrderTotals(12999, "GB", 10)).toEqual({
      subtotalMinor: 12999,
      discountMinor: 1300,
      netMinor: 11699,
      vatMinor: 2340,
      totalMinor: 14039,
    });
  });

  it("calculates IE VAT for EUR values", () => {
    expect(calculateOrderTotals(10000, "IE", 15)).toEqual({
      subtotalMinor: 10000,
      discountMinor: 1500,
      netMinor: 8500,
      vatMinor: 1955,
      totalMinor: 10455,
    });
  });

  it("merges duplicate product quantities", () => {
    expect(
      mergeOrderItemInputs([
        { productId: "chair", quantity: 1 },
        { productId: "chair", quantity: 2 },
      ]),
    ).toEqual([{ productId: "chair", quantity: 3 }]);
  });

  it("rejects invalid quantities", () => {
    expect(() =>
      mergeOrderItemInputs([{ productId: "chair", quantity: 0 }]),
    ).toThrow("Quantity");
  });
});
