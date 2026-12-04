import { expect, test } from '@playwright/test'
import { login, watch } from './helpers'

test('add a volunteer and open the file', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/volunteers')
  await page.getByRole('button', { name: 'متطوع جديد' }).click()
  await page.getByLabel('الاسم رباعي بالعربي').fill('منى إبراهيم عبد الله سالم')
  await page.locator('input[name=phone]').fill('01011112222')
  await page.getByRole('button', { name: 'إضافة' }).click()
  await expect(page).toHaveURL(/\/volunteers\/[0-9a-f-]{36}/)
  await expect(page.getByText('منى إبراهيم عبد الله سالم').first()).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('the seeded activity shows in the daily follow-up', async ({ page }) => {
  await login(page)
  await page.goto('/followups')
  await expect(page.getByText('سارة محمد علي حسن').first()).toBeVisible({ timeout: 15_000 })
})

test('the seeded student shows in the students list and opens', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/students')
  await page.getByText('طالب الاختبار الأول').first().click()
  await expect(page).toHaveURL(/\/students\/[0-9a-f-]{36}/)
  await expect(page.getByRole('button', { name: 'استمارة للطباعة' })).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('save the association page', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: 'صفحة الجمعية' }).click()
  await page.getByLabel('العنوان').fill('سموحة، إسكندرية')
  await page.getByRole('button', { name: 'احفظ' }).click()
  await expect(page.getByText('اتحفظت')).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('add a value to a list in the settings', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: /^الحدث/ }).first().click()
  await page.getByPlaceholder('قيمة جديدة').fill('ورشة فنية')
  await page.getByPlaceholder('قيمة جديدة').press('Enter')
  await expect(page.getByText('ورشة فنية').first()).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('add a new student from the form', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/students/new')
  await page.getByLabel('اسم الطالب رباعي').fill('يوسف محمود حسن علي')
  await page.getByLabel('السنة الدراسية').selectOption('3 ب')
  await page.getByLabel('رقم ولي الأمر').fill('01022223333')
  await page.getByRole('button', { name: 'حفظ', exact: true }).click()
  await expect(page).toHaveURL(/\/students\/[0-9a-f-]{36}$/, { timeout: 15_000 })
  await expect(page.getByText('يوسف محمود حسن علي').first()).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})
