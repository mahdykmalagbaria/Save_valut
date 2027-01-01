import { expect, test } from '@playwright/test'

test('admin sees masked accounts, private lookup and a responsive RTL overview', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Email address' }).fill('admin@savevault.local')
  await page.locator('input[name="password"]').fill('SaveVault!Demo2026')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('link', { name: /^(Administration|ניהול)$/ })).toBeVisible()
  const english = page.getByRole('button', { name: 'English' })
  if (await english.isVisible()) await english.click()
  await page.getByRole('link', { name: 'Administration' }).click()
  await expect(page.getByRole('heading', { name: 'Operations' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'System settings' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Security activity' })).toBeVisible()
  const lookup = page.waitForResponse(response =>
    response.url().includes('/api/admin/users/') && response.request().method() === 'POST')
  await page.getByRole('textbox', { name: 'Full email address' }).fill('demo@savevault.local')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const response = await lookup
  expect(new URL(response.url()).search).toBe('')
  expect(response.status()).toBe(200)
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeVisible()
  await expect(page.getByText('d***@s***', { exact: false })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('@savevault.local')
  await expect(page.getByRole('button', { name: 'Manage', exact: true })).toHaveCount(0)

  await page.setViewportSize({ width: 360, height: 780 })
  await page.getByRole('button', { name: 'עברית' }).click()
  try {
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { name: 'הגדרות מערכת' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  } finally {
    await english.click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  }
})
