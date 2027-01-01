import { test, expect } from '@playwright/test'

test('demo dashboard, session restoration and sign out', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore demo' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Motorcycle', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Hide balance' }).click()
  await expect(page.getByRole('button', { name: 'Show balance' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Total balance', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Wallets', exact: true }).click()
  await expect(page.getByText('Bank account', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Explore demo' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the production worker only caches public files', async ({ page }) => {
  test.skip(process.env.E2E_PREVIEW !== '1', 'Run after npm run build with E2E_PREVIEW=1')
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await page.getByRole('button', { name: 'Explore demo' }).click()
  await expect(page.getByText('Total balance', { exact: true })).toBeVisible()
  const urls = await page.evaluate(async () => {
    const paths: string[] = []
    for (const key of await caches.keys()) {
      const cache = await caches.open(key)
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname)
    }
    return paths
  })
  expect(urls).toContain('/mark.svg')
  expect(urls.some(path => /^\/(api|internal|media)\//.test(path))).toBe(false)
})
