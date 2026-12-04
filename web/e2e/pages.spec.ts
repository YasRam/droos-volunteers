import { expect, test } from '@playwright/test'
import { login, watch } from './helpers'

// Every page an admin can open: it loads, shows no crash card, and the database refuses no call.
const PAGES = [
  '/', '/me', '/me/activities', '/register', '/followups', '/volunteers', '/recruit', '/tree', '/meetings', '/camps',
  '/classes', '/schedule', '/requests', '/certificates', '/stats', '/reports', '/log', '/permissions', '/admin', '/data', '/mail',
  '/students', '/students/new', '/students/admissions', '/students/groups', '/students/requests', '/students/import', '/students/stats',
]

for (const path of PAGES) {
  test(`page ${path}`, async ({ page }) => {
    const problems = watch(page)
    await login(page)
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('الصفحة دي مفتحتش')).toHaveCount(0)
    expect(problems, problems.join('\n')).toEqual([])
  })
}
