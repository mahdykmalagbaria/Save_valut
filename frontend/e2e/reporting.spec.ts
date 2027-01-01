import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore demo' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test('analytics uses inclusive dates and isolates the selected currency', async ({ page }) => {
  await page.goto('/analytics')
  await expect(page.getByRole('heading', { name: 'Activity by month' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Currency' }).click()
  await page.getByRole('option', { name: 'GBP' }).click()
  await page.getByLabel('Start date').fill('2001-01-01')
  await page.getByLabel('End date').fill('2000-12-01')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText(/Choose dates in order/)).toBeVisible()
  await page.getByLabel('End date').fill('2001-02-01')
  await page.getByRole('button', { name: 'Apply' }).click()
  const table = page.getByRole('table', { name: 'Monthly overview' })
  await expect(table.getByRole('row')).toHaveCount(3)
  await expect(table.getByText('£0.00')).toHaveCount(8)
})

test('preview and download a report, then reopen its saved filters', async ({ page }) => {
  await page.goto('/reports')
  await page.getByRole('combobox', { name: 'Report type' }).click()
  await page.getByRole('option', { name: 'Expenses by category' }).click()
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByRole('table', { name: 'Expenses by category' })).toBeVisible()
  const save = page.getByRole('button', { name: 'Save filters' })
  if (await save.isVisible()) await save.click()
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled()
  for (const format of ['CSV', 'PDF']) {
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: format, exact: true }).click()
    const download = await file
    expect(download.suggestedFilename()).toBe('savevault-expenses.' + format.toLowerCase())
    const contents = await readFile(await download.path())
    expect(contents.toString('utf8').trimStart().startsWith(
      format === 'PDF' ? '%PDF-' : 'currency,month,category,expenses',
    )).toBe(true)
  }
  await page.reload()
  await expect(page.getByRole('table', { name: 'Monthly overview' })).toBeVisible()
  const saved = page.getByRole('listitem').filter({ hasText: 'Expenses by category' }).first()
  await saved.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByRole('table', { name: 'Expenses by category' })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 780 })
  await page.getByRole('button', { name: 'עברית' }).click()
  try {
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('table', { name: 'הוצאות לפי קטגוריה' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  } finally {
    await page.getByRole('button', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  }
})
