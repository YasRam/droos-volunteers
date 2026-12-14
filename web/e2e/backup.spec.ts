import { expect, test } from '@playwright/test'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { login, watch } from './helpers'

// Runs after every other test (its own project): restoring replaces the whole database.
test('download a backup of the whole site and restore it', async ({ page }) => {
  test.setTimeout(300_000)
  const problems = watch(page)
  await login(page)
  await page.goto('/admin?tab=data')
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'تنزيل نسخة احتياطية' }).click()])
  expect(file.suggestedFilename()).toMatch(/^droos-backup-.*\.json\.gz$/)
  const path = await file.path()
  const backup = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))
  expect(backup.app).toBe('droos-volunteers')
  expect(backup.counts.volunteers).toBeGreaterThan(0)
  expect(backup.counts.participations).toBeGreaterThan(15_000)
  expect(backup.counts['students.students']).toBeGreaterThan(0)

  // put the same file back: everything must still be there afterwards
  await page.locator('input[type=file][accept*=".gz"]').setInputFiles(path)
  await page.getByLabel('اكتب «استرجاع» للتأكيد').fill('استرجاع')
  const safety = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'استرجع النسخة' }).click()
  await safety
  await expect(page.getByRole('status').getByText(/اترجعت النسخة/)).toBeVisible({ timeout: 120_000 })
  await expect(page.getByText(/^وقف:/)).toHaveCount(0)
  await page.goto('/volunteers')
  await expect(page.getByText('سارة محمد علي حسن').first()).toBeVisible({ timeout: 20_000 })
  await page.goto('/students')
  await expect(page.getByRole('heading', { name: 'الطلاب' }).first()).toBeVisible()

  // the same backup as one Excel file
  await page.goto('/admin?tab=data')
  const [xlsx] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'نسخة Excel' }).click()])
  expect(xlsx.suggestedFilename()).toMatch(/^droos-backup-.*\.xlsx$/)
  expect(problems, problems.join('\n')).toEqual([])
})
