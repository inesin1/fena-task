import { expect, test } from "@playwright/test";

// The monitor allows backorders, so the seeded stock never blocks repeated runs.
test("creates, pays and refunds an order", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Customer email").fill("sean@example.com");
  await expect(page.getByText("Sean Kelly · delivers to IE · pays in EUR")).toBeVisible();
  await page.getByLabel("Coupon code").fill("ALL15");
  await page.getByRole("button", { name: "Increase 27-inch Monitor" }).click();

  const preview = page.locator(".preview");
  await expect(preview.locator(".totals-grand").last()).toHaveText("€292.73");
  await expect(preview.getByText("−€42.00")).toBeVisible();
  await expect(preview.getByText("€54.74")).toBeVisible();
  await expect(preview.getByText("(IE 23%)")).toBeVisible();

  await page.getByRole("button", { name: "Create order" }).click();

  const details = page.getByRole("region", { name: "Order details" });
  await expect(details.locator(".badge").first()).toHaveText("orderpending");
  await expect(details.locator(".totals-grand").last()).toHaveText("€292.73");

  await details.getByRole("button", { name: "Simulate successful payment" }).click();
  await expect(details.locator(".badge").first()).toHaveText("orderpaid");
  await expect(details.locator(".badge").nth(1)).toHaveText("paymentsucceeded");

  await details.getByRole("button", { name: "Refund in full" }).click();
  await expect(details.locator(".badge").first()).toHaveText("orderrefunded");
  await expect(details.getByRole("button", { name: /Simulate|Refund/ })).toHaveCount(0);
});
