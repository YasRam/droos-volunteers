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
  await page.getByPlaceholder('قيمة جديدة').fill('نشاط تجربة ' + Date.now())
  await page.getByRole('button', { name: 'إضافة', exact: true }).click()
  const bad = page.locator('[data-sonner-toast][data-type="error"]')
  await Promise.race([
    expect(page.locator('[data-sonner-toast]').getByText('اتضافت')).toBeVisible({ timeout: 10_000 }),
    bad.first().waitFor({ timeout: 10_000 }).then(async () => { throw new Error('toast: ' + (await bad.first().innerText())) }),
  ])
  expect(problems, problems.join('\n')).toEqual([])
})

test('add a new student from the form', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/students/new')
  await page.getByLabel('اسم الطالب رباعي').fill('يوسف محمود حسن علي')
  await page.getByLabel('الرقم القومي للطالب').fill('31501010212345')
  await page.getByLabel('السنة الدراسية').selectOption({ index: 1 })
  await page.getByLabel(/^العنوان/).fill('سيدي بشر')
  await page.getByLabel(/^اسم المدرسة/).fill('مدرسة النصر')
  await page.getByLabel(/^اسم الأب/).fill('محمود حسن علي سالم')
  await page.getByLabel(/^اسم الأم/).fill('سعاد أحمد علي حسن')
  await page.getByPlaceholder('01xxxxxxxxx أو 03xxxxxxx').first().fill('01033334444')
  await page.getByLabel('رقم ولي الأمر').fill('01022223333')
  await page.getByRole('button', { name: 'حفظ', exact: true }).click()
  const bad = page.locator('[data-sonner-toast][data-type="error"]')
  await Promise.race([
    page.waitForURL(/\/students\/[0-9a-f-]{36}$/, { timeout: 15_000 }),
    bad.first().waitFor({ timeout: 15_000 }).then(async () => { throw new Error('toast: ' + (await bad.first().innerText())) }),
  ])
  await expect(page.getByText('يوسف محمود حسن علي').first()).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

async function xlsx(headers: string[], row: (string | number)[]) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('البيانات')
  ws.addRow(headers)
  ws.addRow(row)
  return Buffer.from(await wb.xlsx.writeBuffer())
}

async function upload(page: import('@playwright/test').Page, tab: string, file: Buffer) {
  await page.goto('/admin?tab=data')
  await page.getByRole('button', { name: tab, exact: true }).click()
  await page.getByRole('button', { name: 'رفع جديد', exact: true }).click()
  await page.locator('input[type=file][accept=".xlsx"]').first().setInputFiles({ name: 'x.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: file })
  await page.getByRole('button', { name: /^إضافة 1/ }).click()
  await expect(page.getByText('اتضاف 1').first()).toBeVisible({ timeout: 15_000 })
}

test('import a meeting with its attendees by name', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  const file = await xlsx(['التاريخ', 'النوع', 'اللجنة', 'المكان', 'الحاضرين'], ['2025-03-01', 'اجتماع', 'تدريس', 'الفرع', 'سارة محمد علي حسن، محمود أحمد سعيد علي'])
  await upload(page, 'اجتماعات وأيام عائلية', file)
  await expect(page.getByText('ناقصين')).toHaveCount(0)
  expect(problems, problems.join('\n')).toEqual([])
})

test('import an old camp with who attended', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  const file = await xlsx(['النوع', 'الاسم', 'من', 'إلى', 'الحاضرين'], ['كامب', 'كامب فايد', '2024-01-26', '2024-01-29', 'سارة محمد علي حسن'])
  await upload(page, 'كامبات', file)
  const warn = page.locator('details', { hasText: 'ناقصين' })
  if (await warn.count()) throw new Error(await warn.innerText())
  expect(problems, problems.join('\n')).toEqual([])
})

test('a volunteers sheet is checked before anything is added', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('البيانات')
  ws.addRow(['الاسم بالعربي', 'التليفون', 'الرقم القومي'])
  ws.addRow(['كريم سامي فؤاد عطية', '01055556666', '29901010200111'])
  ws.addRow(['كريم سامي فؤاد', '01055556666', '29901010200111'])
  ws.addRow(['هالة سامي فؤاد', '01055557777', '30161015280031'])
  await page.goto('/admin?tab=data')
  await page.getByRole('button', { name: 'متطوعين', exact: true }).click()
  // the old data comes down in the template's columns
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'البيانات القديمة', exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/^متطوعين .*\.xlsx$/)
  await page.getByRole('button', { name: 'رفع جديد', exact: true }).click()
  await page.locator('input[type=file][accept=".xlsx"]').first().setInputFiles({ name: 'x.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer()) })
  await expect(page.getByText('نفس الرقم القومي في صف 2')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/شهر الميلاد 61/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^إضافة 1 / })).toBeVisible()
  await page.getByRole('button', { name: 'طلاب', exact: true }).click()
  await page.getByRole('button', { name: 'رفع جديد', exact: true }).click()
  await expect(page.getByRole('button', { name: 'اختار الملف' })).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('one type under two events from the «نوع الحدث» list', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: /^نوع الحدث/ }).first().click()
  const name = 'نوع مشترك ' + Date.now()
  await page.getByPlaceholder('اسم النوع (مادة أو نوع نشاط)').fill(name)
  await page.getByRole('button', { name: 'تدريس', exact: true }).first().click()
  await page.getByRole('button', { name: 'إضافة', exact: true }).click()
  await expect(page.locator('[data-sonner-toast]').getByText('اتضاف')).toBeVisible({ timeout: 10_000 })
  await page.getByPlaceholder(/^دوّر في/).fill(name)
  await page.getByRole('button', { name: 'اجتماع', exact: true }).last().click()
  await expect(page.getByTitle('شيله من «اجتماع»')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTitle('شيله من «تدريس»')).toBeVisible()
  expect(problems, problems.join('\n')).toEqual([])
})

test('filter volunteers on any column', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/volunteers')
  await page.getByRole('button', { name: /^فلاتر/ }).click()
  await page.getByRole('button', { name: 'شرط', exact: true }).click()
  await page.getByLabel('العمود', { exact: true }).selectOption({ label: 'التليفون' })
  await page.getByLabel('الشرط', { exact: true }).selectOption({ label: 'فيه' })
  await page.getByLabel('القيمة', { exact: true }).fill('nothing-has-this')
  await expect(page.getByText(/^بيظهر 0 من/)).toBeVisible()
  await page.getByRole('button', { name: 'امسح الشروط' }).click()
  await expect(page.getByText(/^بيظهر 0 من/)).toHaveCount(0)
  expect(problems, problems.join('\n')).toEqual([])
})

test('add a type under an event', async ({ page }) => {
  const problems = watch(page)
  await login(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: /^الحدث/ }).first().click()
  await page.getByRole('button', { name: /^الأنواع/ }).first().click()
  await page.getByPlaceholder(/^نوع جديد تحت/).fill('نوع تجربة ' + Date.now())
  await page.getByPlaceholder(/^نوع جديد تحت/).press('Enter')
  await expect(page.locator('[data-sonner-toast]').getByText('اتضاف')).toBeVisible({ timeout: 10_000 })
  expect(problems, problems.join('\n')).toEqual([])
})
