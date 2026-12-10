import { expect, test } from '@playwright/test'

// The monitor allows backorders, so the seeded stock never blocks repeated runs.
test('should create, pay and refund an order', async ({ page }) => {
  await page.goto('/')

  await page.getByLabel('Customer email').fill('sean@example.com')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByText('sean@example.com · delivers to IE · pays in EUR'),
  ).toBeVisible()
  await page.getByLabel('Coupon code').fill('ALL15')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('15% off all items')).toBeVisible()
  await page.getByRole('button', { name: 'Increase 27-inch Monitor' }).click()

  const preview = page.getByRole('region', { name: 'Order preview' })
  await expect(preview.getByText('−€42.00')).toBeVisible()
  await expect(preview.getByText('€54.74')).toBeVisible()
  await expect(preview.getByText('(IE 23%)')).toBeVisible()
  await expect(preview.getByText('€292.73')).toBeVisible()

  await page.getByRole('button', { name: 'Create order' }).click()

  const details = page.getByRole('dialog', { name: 'Order details' })
  await expect(details.getByText('order: pending')).toBeVisible()
  await expect(details.getByText('€292.73')).toBeVisible()

  await details
    .getByRole('button', { name: 'Simulate successful payment' })
    .click()
  await expect(details.getByText('order: paid')).toBeVisible()
  await expect(details.getByText('payment: succeeded')).toBeVisible()

  await details.getByRole('button', { name: 'Refund in full' }).click()
  await expect(details.getByText('order: refunded')).toBeVisible()
  await expect(
    details.getByRole('button', { name: /Simulate|Refund/ }),
  ).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
})
