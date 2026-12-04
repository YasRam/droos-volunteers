import { expect, type Page } from '@playwright/test'

export const ADMIN = { email: 'admin@e2e.test', password: 'e2e-admin-password' }

export async function login(page: Page) {
  await page.goto('/')
  await page.getByPlaceholder('الإيميل').first().fill(ADMIN.email)
  await page.getByPlaceholder('كلمة السر').first().fill(ADMIN.password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await expect(page.getByPlaceholder('كلمة السر')).toHaveCount(0, { timeout: 20_000 })
}

/** Watches the page for crashes and for API calls the database refused. */
export function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('response', (r) => {
    const u = r.url()
    if (!/\/(rest|auth|storage)\/v1\//.test(u)) return
    if (r.status() >= 500 || r.status() === 401 || r.status() === 403) problems.push(`${r.status()} ${r.request().method()} ${u.replace(/^https?:\/\/[^/]+/, '')}`)
  })
  return problems
}
