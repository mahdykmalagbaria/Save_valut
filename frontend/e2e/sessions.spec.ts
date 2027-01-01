import { expect, test } from '@playwright/test'

for (const scenario of ['reload', 'expired request']) {
  test('a second tab cannot replace the first sign-in on ' + scenario, async ({ page, context }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Explore demo' }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0)

    const second = await context.newPage()
    await second.goto('/')
    await second.getByLabel('Email address').fill('admin@savevault.local')
    await second.locator('input[name="password"]').fill('SaveVault!Demo2026')
    await second.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(second.getByRole('link', { name: 'Administration' })).toBeVisible()

    const refresh = page.waitForResponse('**/api/auth/refresh/')
    let mutations = 0
    if (scenario === 'reload') {
      await page.reload()
    } else {
      await page.route('**/api/auth/me/', async route => {
        if (route.request().method() !== 'PATCH') return route.continue()
        mutations++
        await route.fulfill({ status: 401, json: { detail: 'Session expired.' } })
      })
      await page.getByRole('button', { name: /^(Light|Dark) mode$/ }).click()
    }
    expect((await refresh).status()).toBe(401)
    await expect(page.getByRole('button', { name: 'Explore demo' })).toBeVisible()
    expect(mutations).toBe(scenario === 'reload' ? 0 : 1)
    await second.reload()
    await expect(second.getByRole('link', { name: 'Administration' })).toBeVisible()
  })
}

test('the Google sign-in script loads only after opting in', async ({ page }) => {
  await page.route('**/api/auth/config/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json(), google_client_id: 'test' } })
  })
  let scripts = 0
  await page.route('https://accounts.google.com/**', async route => {
    scripts++
    await route.abort()
  })
  await page.goto('/')
  const consent = page.getByRole('button', { name: 'Continue with Google' })
  await expect(consent).toBeVisible()
  expect(scripts).toBe(0)
  await consent.click()
  await expect(page.getByText('Google sign-in is unavailable.')).toBeVisible()
  expect(scripts).toBe(1)
})
