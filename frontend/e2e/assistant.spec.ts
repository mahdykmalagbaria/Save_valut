import { expect, test } from '@playwright/test'

test('demo assistant stays local, requires authentication and isolates currencies', async ({ page }) => {
  const posts: string[] = []
  page.on('request', request => {
    if (request.url().includes('/assistant/') && request.method() === 'POST') posts.push(request.url())
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore demo' }).click()
  await page.getByRole('link', { name: 'Savings assistant' }).click()
  await expect(page.getByText(/Local summary only/)).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByText(/Income exceeds expenses/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Currency' }).click()
  await page.getByRole('option', { name: 'EUR' }).click()
  await expect(page.getByText('€0.00', { exact: true })).toHaveCount(3)
  expect(posts).toEqual([])
})

test('AI explanation needs a fresh opt-in for each request', async ({ page }) => {
  let sent = 0
  await page.route('**/api/assistant/?*', route => route.fulfill({ json: {
    summary: { income: '60.00', expenses: '40.00', net_savings: '10.00', language: 'en', currency: 'ILS' },
    difference: '20.00', preview: 'mock-preview',
  } }))
  await page.route('**/api/assistant/explain/', route => {
    expect(route.request().postDataJSON()).toEqual({ currency: 'ILS', consent: true, preview: 'mock-preview' })
    sent++
    return route.fulfill({ json: { answer: 'Example response' } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore demo' }).click()
  await page.getByRole('link', { name: 'Savings assistant' }).click()
  const ask = page.getByRole('button', { name: 'Explain this month' })
  await expect(ask).toBeDisabled()
  expect(sent).toBe(0)
  await page.getByRole('checkbox').check()
  await ask.click()
  await expect(page.getByText('Example response')).toBeVisible()
  await expect(ask).toBeDisabled()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  expect(sent).toBe(1)
})
